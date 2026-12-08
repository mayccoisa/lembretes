import * as fs from 'node:fs';
import * as net from 'node:net';
import * as os from 'node:os';
import * as path from 'node:path';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import type { RepositorioLembretes } from './repositorio';
import { gerarChaveEntre } from '../src/contracts/ordem';
import { lerTagsJson, normalizarListaTags } from '../src/contracts/tags';
import { chaveTag } from '../src/contracts/cadastroTags';
import {
  MENSAGEM_ERRO_NOME_PASTA,
  chaveNomePasta,
  ordenarPastas,
  validarNomePasta,
  type Pasta,
} from '../src/contracts/pastas';
import {
  calcularProximoCicloRecorrente,
  lacoEstaOcultoAteProximoCiclo,
  lacoTemConteudoValido,
  lacoVenceHoje,
  type AtualizarLacoInput,
  type CorFita,
  type EstadoLaco,
  type ItemChecklist,
  type Laco,
  type ModoConteudo,
  type NovoLacoInput,
  type RecorrenciaLaco,
} from '../src/contracts/laco';

const PORTA_SINCRONIA_APP = 49871;

export function resolverCaminhoBanco(): string {
  if (process.env.LEMBRETES_DB_PATH) {
    const dir = path.dirname(process.env.LEMBRETES_DB_PATH);
    fs.mkdirSync(dir, { recursive: true });
    return process.env.LEMBRETES_DB_PATH;
  }
  const baseAppData =
    process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  const pasta = path.join(baseAppData, 'com.mayconrocha.lembretes');
  fs.mkdirSync(pasta, { recursive: true });
  return path.join(pasta, 'lembretes.db');
}

function notificarJanelaAberta(): void {
  if (process.env.LEMBRETES_DB_PATH) return;
  const sock = new net.Socket();
  sock.setTimeout(300);
  sock.on('error', () => sock.destroy());
  sock.on('timeout', () => sock.destroy());
  sock.connect(PORTA_SINCRONIA_APP, '127.0.0.1', () => {
    sock.write('RECARREGAR\n', () => sock.end());
  });
}

function abrirBanco(): DatabaseSync {
  const db = new DatabaseSync(resolverCaminhoBanco());
  db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL;');

  const rowVersao = db.prepare('PRAGMA user_version').get() as { user_version?: number } | undefined;
  const versao = rowVersao?.user_version ?? 0;

  if (versao < 1) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS lacos (
        id TEXT PRIMARY KEY NOT NULL,
        titulo TEXT NOT NULL DEFAULT '',
        modo TEXT NOT NULL DEFAULT 'texto',
        texto TEXT NOT NULL DEFAULT '',
        itens_json TEXT NOT NULL DEFAULT '[]',
        cor_fita TEXT NOT NULL DEFAULT 'carmim',
        imagem_url TEXT,
        imagem_nome TEXT,
        fixado INTEGER NOT NULL DEFAULT 0,
        lembrar_em TEXT,
        notificado_em TEXT,
        estado TEXT NOT NULL DEFAULT 'ativo',
        desfeito_em TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT,
        sync_version INTEGER NOT NULL DEFAULT 1
      );
      CREATE INDEX IF NOT EXISTS idx_lacos_estado ON lacos(estado, deleted_at);
      PRAGMA user_version = 1;
    `);
  }

  if (versao < 2) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS lacos_historico (
        seq INTEGER PRIMARY KEY AUTOINCREMENT,
        operacao TEXT NOT NULL,
        laco_id TEXT NOT NULL,
        titulo TEXT NOT NULL,
        modo TEXT NOT NULL,
        texto TEXT NOT NULL,
        itens_json TEXT NOT NULL,
        cor_fita TEXT NOT NULL,
        imagem_url TEXT,
        imagem_nome TEXT,
        estado TEXT NOT NULL,
        registrado_em TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TRIGGER IF NOT EXISTS trg_lacos_hist_insert
      AFTER INSERT ON lacos
      BEGIN
        INSERT INTO lacos_historico (
          operacao, laco_id, titulo, modo, texto, itens_json,
          cor_fita, imagem_url, imagem_nome, estado
        ) VALUES (
          'INSERT', NEW.id, NEW.titulo, NEW.modo, NEW.texto, NEW.itens_json,
          NEW.cor_fita, NEW.imagem_url, NEW.imagem_nome, NEW.estado
        );
      END;

      CREATE TRIGGER IF NOT EXISTS trg_lacos_hist_update
      AFTER UPDATE ON lacos
      BEGIN
        INSERT INTO lacos_historico (
          operacao, laco_id, titulo, modo, texto, itens_json,
          cor_fita, imagem_url, imagem_nome, estado
        ) VALUES (
          'UPDATE', NEW.id, NEW.titulo, NEW.modo, NEW.texto, NEW.itens_json,
          NEW.cor_fita, NEW.imagem_url, NEW.imagem_nome, NEW.estado
        );
      END;

      CREATE TRIGGER IF NOT EXISTS trg_lacos_hist_delete
      AFTER DELETE ON lacos
      BEGIN
        INSERT INTO lacos_historico (
          operacao, laco_id, titulo, modo, texto, itens_json,
          cor_fita, imagem_url, imagem_nome, estado
        ) VALUES (
          'DELETE', OLD.id, OLD.titulo, OLD.modo, OLD.texto, OLD.itens_json,
          OLD.cor_fita, OLD.imagem_url, OLD.imagem_nome, OLD.estado
        );
      END;

      PRAGMA user_version = 2;
    `);
  }

  if (versao < 3) {
    db.exec(`
      ALTER TABLE lacos ADD COLUMN recorrencia TEXT;
      ALTER TABLE lacos ADD COLUMN intervalo_recorrencia INTEGER NOT NULL DEFAULT 1;
      ALTER TABLE lacos ADD COLUMN oculto_ate TEXT;
      ALTER TABLE lacos ADD COLUMN chave_externa TEXT;
      ALTER TABLE lacos ADD COLUMN canal_origem TEXT;
      CREATE INDEX IF NOT EXISTS idx_lacos_chave_ext ON lacos(chave_externa, deleted_at);
      PRAGMA user_version = 3;
    `);
  }

  if (versao < 4) {
    // Idêntica à migração 004 do Rust (src-tauri/src/db.rs): ordem manual do mural.
    db.exec(`
      ALTER TABLE lacos ADD COLUMN ordem TEXT;
      PRAGMA user_version = 4;
    `);
  }

  if (versao < 5) {
    // Idêntica à migração 005 do Rust (src-tauri/src/db.rs): tags do laço.
    db.exec(`
      ALTER TABLE lacos ADD COLUMN tags_json TEXT NOT NULL DEFAULT '[]';
      PRAGMA user_version = 5;
    `);
  }

  if (versao < 6) {
    // Idêntica à migração 006 do Rust (src-tauri/src/db.rs): pastas e pasta_id no laço e no histórico.
    db.exec('BEGIN');
    try {
      db.exec(`
        CREATE TABLE IF NOT EXISTS pastas (
          id TEXT PRIMARY KEY,
          nome TEXT NOT NULL,
          ordem TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          deleted_at TEXT
        );
        ALTER TABLE lacos ADD COLUMN pasta_id TEXT;
        CREATE INDEX IF NOT EXISTS idx_lacos_pasta ON lacos(pasta_id);
        ALTER TABLE lacos_historico ADD COLUMN pasta_id TEXT;

        DROP TRIGGER IF EXISTS trg_lacos_hist_insert;
        CREATE TRIGGER trg_lacos_hist_insert
        AFTER INSERT ON lacos
        BEGIN
          INSERT INTO lacos_historico (
            operacao, laco_id, titulo, modo, texto, itens_json,
            cor_fita, imagem_url, imagem_nome, estado, pasta_id
          ) VALUES (
            'INSERT', NEW.id, NEW.titulo, NEW.modo, NEW.texto, NEW.itens_json,
            NEW.cor_fita, NEW.imagem_url, NEW.imagem_nome, NEW.estado, NEW.pasta_id
          );
        END;

        DROP TRIGGER IF EXISTS trg_lacos_hist_update;
        CREATE TRIGGER trg_lacos_hist_update
        AFTER UPDATE ON lacos
        BEGIN
          INSERT INTO lacos_historico (
            operacao, laco_id, titulo, modo, texto, itens_json,
            cor_fita, imagem_url, imagem_nome, estado, pasta_id
          ) VALUES (
            'UPDATE', NEW.id, NEW.titulo, NEW.modo, NEW.texto, NEW.itens_json,
            NEW.cor_fita, NEW.imagem_url, NEW.imagem_nome, NEW.estado, NEW.pasta_id
          );
        END;

        DROP TRIGGER IF EXISTS trg_lacos_hist_delete;
        CREATE TRIGGER trg_lacos_hist_delete
        AFTER DELETE ON lacos
        BEGIN
          INSERT INTO lacos_historico (
            operacao, laco_id, titulo, modo, texto, itens_json,
            cor_fita, imagem_url, imagem_nome, estado, pasta_id
          ) VALUES (
            'DELETE', OLD.id, OLD.titulo, OLD.modo, OLD.texto, OLD.itens_json,
            OLD.cor_fita, OLD.imagem_url, OLD.imagem_nome, OLD.estado, OLD.pasta_id
          );
        END;

        PRAGMA user_version = 6;
      `);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  // A migração 007 (pasta_atualizada_em) é do app; o MCP só usa a coluna quando ela existe.
  return db;
}

const COLUNAS_LACO = `
  id, titulo, modo, texto, itens_json, cor_fita,
  imagem_url, imagem_nome, fixado, lembrar_em, notificado_em,
  recorrencia, intervalo_recorrencia, oculto_ate, chave_externa, canal_origem,
  estado, desfeito_em, created_at, updated_at, deleted_at, sync_version, ordem, tags_json, pasta_id
`;

interface LinhaSqlite {
  id: string;
  titulo: string;
  modo: string;
  texto: string;
  itens_json: string;
  cor_fita: string;
  imagem_url: string | null;
  imagem_nome: string | null;
  fixado: number;
  lembrar_em: string | null;
  notificado_em: string | null;
  recorrencia: string | null;
  intervalo_recorrencia: number;
  oculto_ate: string | null;
  chave_externa: string | null;
  canal_origem: string | null;
  estado: string;
  desfeito_em: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  sync_version: number;
  ordem: string | null;
  tags_json: string | null;
  pasta_id: string | null;
}

function mapearLinha(row: LinhaSqlite): Laco {
  let itens: ItemChecklist[] = [];
  try {
    itens = JSON.parse(row.itens_json) as ItemChecklist[];
  } catch {
    itens = [];
  }
  return {
    id: row.id,
    titulo: row.titulo,
    modo: row.modo as ModoConteudo,
    texto: row.texto,
    itens,
    corFita: row.cor_fita as CorFita,
    imagemUrl: row.imagem_url,
    imagemNome: row.imagem_nome,
    fixado: Boolean(row.fixado),
    lembrarEm: row.lembrar_em,
    notificadoEm: row.notificado_em,
    recorrencia: (row.recorrencia as RecorrenciaLaco | null) ?? null,
    intervaloRecorrencia: row.intervalo_recorrencia ?? 1,
    ocultoAte: row.oculto_ate,
    chaveExterna: row.chave_externa,
    canalOrigem: row.canal_origem,
    estado: row.estado as EstadoLaco,
    desfeitoEm: row.desfeito_em,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
    syncVersion: row.sync_version,
    ordem: row.ordem ?? null,
    tags: lerTagsJson(row.tags_json),
    pastaId: row.pasta_id ?? null,
  };
}

/** Pasta como o laço a devolve: só id e nome. */
export interface PastaDoLaco {
  id: string;
  nome: string;
}

/** Laço como o MCP devolve: o registro do banco mais a pasta viva em que ele está (null = Sem pasta). */
export type LacoMcp = Laco & { pasta: PastaDoLaco | null };

interface LinhaPasta {
  id: string;
  nome: string;
  ordem: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

function mapearPasta(row: LinhaPasta): Pasta {
  return {
    id: row.id,
    nome: row.nome,
    ordem: row.ordem,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
  };
}

/** Pastas vivas na ordem de exibição do app (ordem manual, depois o nome sem acento). */
function lerPastasVivas(db: DatabaseSync): Pasta[] {
  const rows = db
    .prepare(`SELECT id, nome, ordem, created_at, updated_at, deleted_at FROM pastas WHERE deleted_at IS NULL`)
    .all() as unknown as LinhaPasta[];
  return ordenarPastas(rows.map(mapearPasta));
}

/** A coluna lacos.pasta_atualizada_em nasce na migração 007 do app; o MCP funciona com e sem ela. */
function temPastaAtualizadaEm(db: DatabaseSync): boolean {
  const colunas = db.prepare(`PRAGMA table_info('lacos')`).all() as unknown as Array<{ name: string }>;
  return colunas.some((c) => c.name === 'pasta_atualizada_em');
}

/** Laço com pasta que não existe mais conta como Sem pasta, como no app (lacoPassaFiltroPasta). */
function anexarPasta(laco: Laco, pastasPorId: ReadonlyMap<string, Pasta>): LacoMcp {
  const pasta = laco.pastaId ? pastasPorId.get(laco.pastaId) : undefined;
  return { ...laco, pasta: pasta ? { id: pasta.id, nome: pasta.nome } : null };
}

function mapaDePastas(db: DatabaseSync): Map<string, Pasta> {
  return new Map(lerPastasVivas(db).map((p) => [p.id, p]));
}

function lerPorId(db: DatabaseSync, id: string): LacoMcp {
  const row = db
    .prepare(`SELECT ${COLUNAS_LACO} FROM lacos WHERE id = ? AND deleted_at IS NULL`)
    .get(id) as unknown as LinhaSqlite | undefined;
  if (!row) {
    throw new Error(`Laco nao encontrado: ${id}`);
  }
  return anexarPasta(mapearLinha(row), mapaDePastas(db));
}

function descreverPastas(pastas: Pasta[]): string {
  return pastas.length ? pastas.map((p) => `"${p.nome}" (id ${p.id})`).join(', ') : 'nenhuma';
}

/**
 * Acha a pasta viva pelo id ou pelo nome (sem diferença de caixa e acento).
 * Nome inexistente ou ambíguo vira erro que diz o que fazer.
 */
function resolverPasta(db: DatabaseSync, bruto: string): Pasta {
  const ref = bruto.trim();
  if (!ref) {
    throw new Error('Informe o nome ou o id da pasta. Para deixar o laco em Sem pasta, mande pasta: null.');
  }
  const pastas = lerPastasVivas(db);
  const porId = pastas.find((p) => p.id === ref);
  if (porId) return porId;

  const chave = chaveNomePasta(ref);
  const porNome = pastas.filter((p) => chaveNomePasta(p.nome) === chave);
  if (porNome.length === 1) return porNome[0];
  if (porNome.length > 1) {
    throw new Error(
      `O nome "${ref}" corresponde a ${porNome.length} pastas: ${descreverPastas(porNome)}. Repita passando o id da pasta.`
    );
  }

  const apagada = db
    .prepare(`SELECT nome FROM pastas WHERE id = ? AND deleted_at IS NOT NULL`)
    .get(ref) as { nome?: string } | undefined;
  if (apagada?.nome !== undefined) {
    throw new Error(
      `A pasta "${apagada.nome}" (id ${ref}) foi apagada. Pastas existentes: ${descreverPastas(pastas)}. Use criar_pasta para criar outra.`
    );
  }

  const parecidas = chave
    ? pastas.filter((p) => {
        const outra = chaveNomePasta(p.nome);
        return outra.includes(chave) || chave.includes(outra);
      })
    : [];
  const sugestao = parecidas.length ? ` Talvez voce quis dizer: ${descreverPastas(parecidas)}.` : '';
  throw new Error(
    `A pasta "${ref}" nao existe.${sugestao} Pastas existentes: ${descreverPastas(pastas)}. Use listar_pastas para ver os ids ou criar_pasta para criar a pasta antes.`
  );
}

/**
 * Troca a pasta do laço. Sobe updated_at e sync_version (e pasta_atualizada_em, quando a coluna existe)
 * para a sincronização do app pegar. Devolve false quando o laço já estava nessa pasta.
 */
function gravarPastaDoLaco(db: DatabaseSync, lacoId: string, pastaId: string | null, agora: string): boolean {
  const atual = db
    .prepare(`SELECT pasta_id FROM lacos WHERE id = ? AND deleted_at IS NULL`)
    .get(lacoId) as { pasta_id?: string | null } | undefined;
  if (!atual) {
    throw new Error(`Laco nao encontrado: ${lacoId}. Use listar_lacos para conferir o id.`);
  }
  const vivas = mapaDePastas(db);
  const efetiva = atual.pasta_id && vivas.has(atual.pasta_id) ? atual.pasta_id : null;
  if (efetiva === pastaId) return false;

  const extra = temPastaAtualizadaEm(db) ? ', pasta_atualizada_em = ?' : '';
  const params: Array<string | null> = [pastaId, agora];
  if (extra) params.push(agora);
  params.push(lacoId);
  db.prepare(
    `UPDATE lacos SET pasta_id = ?, updated_at = ?, sync_version = sync_version + 1${extra}
     WHERE id = ? AND deleted_at IS NULL`
  ).run(...params);
  return true;
}

function contarAtivosPorPasta(db: DatabaseSync): Map<string | null, number> {
  const rows = db
    .prepare(
      `SELECT pasta_id, COUNT(*) AS total FROM lacos
       WHERE deleted_at IS NULL AND estado = 'ativo' GROUP BY pasta_id`
    )
    .all() as unknown as Array<{ pasta_id: string | null; total: number }>;
  const vivas = mapaDePastas(db);
  const contagem = new Map<string | null, number>();
  for (const row of rows) {
    const chave = row.pasta_id && vivas.has(row.pasta_id) ? row.pasta_id : null;
    contagem.set(chave, (contagem.get(chave) ?? 0) + Number(row.total));
  }
  return contagem;
}

export interface PastaMcp {
  id: string;
  nome: string;
  ordem: string | null;
  lacosAtivos: number;
  createdAt: string;
  updatedAt: string;
}

export function mcpListarPastas(): { total: number; pastas: PastaMcp[]; semPasta: { lacosAtivos: number } } {
  const db = abrirBanco();
  try {
    const contagem = contarAtivosPorPasta(db);
    const pastas = lerPastasVivas(db).map((p) => ({
      id: p.id,
      nome: p.nome,
      ordem: p.ordem ?? null,
      lacosAtivos: contagem.get(p.id) ?? 0,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
    }));
    return { total: pastas.length, pastas, semPasta: { lacosAtivos: contagem.get(null) ?? 0 } };
  } finally {
    db.close();
  }
}

/** Resolve nome ou id de pasta para o filtro de listar_lacos. */
export function mcpResolverPasta(ref: string): PastaDoLaco {
  const db = abrirBanco();
  try {
    const pasta = resolverPasta(db, ref);
    return { id: pasta.id, nome: pasta.nome };
  } finally {
    db.close();
  }
}

function erroNomePasta(db: DatabaseSync, bruto: string, ignorarId?: string): string | null {
  const vivas = lerPastasVivas(db);
  const validacao = validarNomePasta(bruto, vivas, ignorarId);
  if (validacao.ok) return null;
  if (validacao.erro === 'repetido') {
    const chave = chaveNomePasta(bruto);
    const dona = vivas.find((p) => p.id !== ignorarId && chaveNomePasta(p.nome) === chave);
    return `${MENSAGEM_ERRO_NOME_PASTA.repetido} A pasta "${dona?.nome}" (id ${dona?.id}) ja usa esse nome (caixa e acento nao diferenciam). Use essa pasta ou escolha outro nome.`;
  }
  return MENSAGEM_ERRO_NOME_PASTA[validacao.erro];
}

export function mcpCriarPasta(nomeBruto: string): PastaMcp {
  const db = abrirBanco();
  try {
    const erro = erroNomePasta(db, nomeBruto);
    if (erro) throw new Error(erro);
    const validacao = validarNomePasta(nomeBruto, []);
    const nome = validacao.ok ? validacao.nome : '';
    const id = randomUUID();
    const agora = new Date().toISOString();
    db.prepare(
      `INSERT INTO pastas (id, nome, ordem, created_at, updated_at, deleted_at) VALUES (?, ?, NULL, ?, ?, NULL)`
    ).run(id, nome, agora, agora);
    notificarJanelaAberta();
    return { id, nome, ordem: null, lacosAtivos: 0, createdAt: agora, updatedAt: agora };
  } finally {
    db.close();
  }
}

export function mcpRenomearPasta(ref: string, nomeBruto: string): PastaMcp & { nomeAnterior: string } {
  const db = abrirBanco();
  try {
    const pasta = resolverPasta(db, ref);
    const erro = erroNomePasta(db, nomeBruto, pasta.id);
    if (erro) throw new Error(erro);
    const validacao = validarNomePasta(nomeBruto, []);
    const nome = validacao.ok ? validacao.nome : pasta.nome;
    const agora = new Date().toISOString();
    db.prepare(`UPDATE pastas SET nome = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL`).run(
      nome,
      agora,
      pasta.id
    );
    const lacosAtivos = contarAtivosPorPasta(db).get(pasta.id) ?? 0;
    notificarJanelaAberta();
    return {
      id: pasta.id,
      nome,
      nomeAnterior: pasta.nome,
      ordem: pasta.ordem ?? null,
      lacosAtivos,
      createdAt: pasta.createdAt,
      updatedAt: agora,
    };
  } finally {
    db.close();
  }
}

/** Marca a pasta como apagada e devolve os laços dela para Sem pasta na mesma transação. Nunca apaga laço. */
export function mcpApagarPasta(ref: string): { pastaApagada: PastaDoLaco; lacosDevolvidosParaSemPasta: number } {
  const db = abrirBanco();
  try {
    const pasta = resolverPasta(db, ref);
    const agora = new Date().toISOString();
    const comColuna = temPastaAtualizadaEm(db);
    db.exec('BEGIN IMMEDIATE');
    try {
      const vivos = db
        .prepare(`SELECT COUNT(*) AS total FROM lacos WHERE pasta_id = ? AND deleted_at IS NULL`)
        .get(pasta.id) as { total: number };
      db.prepare(`UPDATE pastas SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL`).run(
        agora,
        agora,
        pasta.id
      );
      db.prepare(
        `UPDATE lacos SET pasta_id = NULL, updated_at = ?, sync_version = sync_version + 1${
          comColuna ? ', pasta_atualizada_em = ?' : ''
        } WHERE pasta_id = ?`
      ).run(...(comColuna ? [agora, agora, pasta.id] : [agora, pasta.id]));
      db.exec('COMMIT');
      notificarJanelaAberta();
      return {
        pastaApagada: { id: pasta.id, nome: pasta.nome },
        lacosDevolvidosParaSemPasta: Number(vivos.total),
      };
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  } finally {
    db.close();
  }
}

/** pastaRef null tira o laço da pasta (Sem pasta). */
export function mcpMoverLacoParaPasta(
  lacoId: string,
  pastaRef: string | null
): { mudou: boolean; laco: LacoMcp } {
  const db = abrirBanco();
  try {
    const pastaId = pastaRef === null ? null : resolverPasta(db, pastaRef).id;
    const mudou = gravarPastaDoLaco(db, lacoId, pastaId, new Date().toISOString());
    const laco = lerPorId(db, lacoId);
    if (mudou) notificarJanelaAberta();
    return { mudou, laco };
  } finally {
    db.close();
  }
}

/** Cartão criado pelo MCP entra no topo do seu grupo (O-3), como no app. */
function chaveTopoDoGrupoMcp(db: DatabaseSync, fixado: boolean): string {
  const linha = db
    .prepare(
      `SELECT ordem FROM lacos
       WHERE deleted_at IS NULL AND estado = 'ativo' AND fixado = ? AND ordem IS NOT NULL
       ORDER BY ordem ASC LIMIT 1`
    )
    .get(fixado ? 1 : 0) as { ordem?: string } | undefined;
  return gerarChaveEntre(null, linha?.ordem ?? null);
}

export function mcpListarTodos(): LacoMcp[] {
  const db = abrirBanco();
  try {
    const rows = db
      .prepare(
        `SELECT ${COLUNAS_LACO} FROM lacos WHERE deleted_at IS NULL ORDER BY fixado DESC, ordem IS NOT NULL, ordem ASC, updated_at DESC`
      )
      .all() as unknown as LinhaSqlite[];
    const pastas = mapaDePastas(db);
    return rows.map((row) => anexarPasta(mapearLinha(row), pastas));
  } finally {
    db.close();
  }
}

export function mcpResumoHoje() {
  const todos = mcpListarTodos();
  const agora = new Date();
  const agoraMs = agora.getTime();
  const ativosVisiveis = todos.filter(
    (l) => l.estado === 'ativo' && !lacoEstaOcultoAteProximoCiclo(l, agoraMs)
  );
  const agendadosProximoCiclo = todos.filter((l) => lacoEstaOcultoAteProximoCiclo(l, agoraMs));
  const vencendoHoje = todos.filter((l) => lacoVenceHoje(l, agora));
  const jaVencidos = vencendoHoje.filter(
    (l) => l.lembrarEm && new Date(l.lembrarEm).getTime() <= agoraMs
  );

  return {
    totalAtivosVisiveis: ativosVisiveis.length,
    totalAgendadosProximoCiclo: agendadosProximoCiclo.length,
    totalVencendoHoje: vencendoHoje.length,
    totalJaNoHorarioOuAtrasados: jaVencidos.length,
    lembretesDeHoje: vencendoHoje,
  };
}

/**
 * pastaRef: nome ou id da pasta; null deixa em Sem pasta; undefined não mexe (na atualização por
 * chaveExterna, o laço fica na pasta em que já está).
 */
export function mcpCriarOuAtualizarLaco(
  input: NovoLacoInput,
  pastaRef?: string | null
): { acao: 'criado' | 'atualizado'; laco: LacoMcp } {
  if (!lacoTemConteudoValido(input)) {
    throw new Error('Informe ao menos titulo, texto ou itens para criar o laco.');
  }

  const db = abrirBanco();
  try {
    const pastaId = pastaRef === undefined || pastaRef === null ? null : resolverPasta(db, pastaRef).id;
    const chaveLimpa = input.chaveExterna?.trim() || null;
    if (chaveLimpa) {
      const existente = db
        .prepare(
          `SELECT id FROM lacos WHERE chave_externa = ? AND estado = 'ativo' AND deleted_at IS NULL LIMIT 1`
        )
        .get(chaveLimpa) as { id?: string } | undefined;

      if (existente?.id) {
        if (pastaRef !== undefined) {
          gravarPastaDoLaco(db, existente.id, pastaId, new Date().toISOString());
        }
        db.close();
        const editado = mcpAtualizarLaco({
          id: existente.id,
          titulo: input.titulo,
          modo: input.modo,
          texto: input.texto,
          itens: input.itens,
          corFita: input.corFita,
          fixado: input.fixado,
          lembrarEm: input.lembrarEm,
          recorrencia: input.recorrencia,
          intervaloRecorrencia: input.intervaloRecorrencia,
          chaveExterna: chaveLimpa,
          canalOrigem: input.canalOrigem,
          tags: input.tags,
        });
        return { acao: 'atualizado', laco: editado };
      }
    }

    const id = randomUUID();
    const agora = new Date().toISOString();
    const itensFiltrados = (input.itens ?? []).filter((i) => i.texto.trim().length > 0);
    const intervalo = Math.max(1, Math.floor(input.intervaloRecorrencia ?? 1));
    const comColunaPasta = temPastaAtualizadaEm(db);

    db.prepare(
      `INSERT INTO lacos (
        id, titulo, modo, texto, itens_json, cor_fita,
        imagem_url, imagem_nome, fixado, lembrar_em, notificado_em,
        recorrencia, intervalo_recorrencia, oculto_ate, chave_externa, canal_origem,
        estado, desfeito_em, created_at, updated_at, deleted_at, sync_version, ordem, tags_json,
        pasta_id${comColunaPasta ? ', pasta_atualizada_em' : ''}
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, NULL, ?, ?, 'ativo', NULL, ?, ?, NULL, 1, ?, ?, ?${
        comColunaPasta ? ', ?' : ''
      })`
    ).run(
      id,
      (input.titulo ?? '').trim(),
      input.modo ?? 'texto',
      input.texto ?? '',
      JSON.stringify(itensFiltrados),
      input.corFita ?? 'ambar',
      input.imagemUrl ?? null,
      input.imagemNome ?? null,
      input.fixado ? 1 : 0,
      input.lembrarEm ?? null,
      input.recorrencia ?? null,
      intervalo,
      chaveLimpa,
      input.canalOrigem?.trim() || null,
      agora,
      agora,
      chaveTopoDoGrupoMcp(db, Boolean(input.fixado)),
      JSON.stringify(normalizarListaTags(input.tags)),
      pastaId,
      ...(comColunaPasta ? [pastaId ? agora : null] : [])
    );

    const criado = lerPorId(db, id);
    notificarJanelaAberta();
    return { acao: 'criado', laco: criado };
  } finally {
    if (db.isOpen) db.close();
  }
}

export function mcpAtualizarLaco(input: AtualizarLacoInput): LacoMcp {
  const db = abrirBanco();
  try {
    const atual = lerPorId(db, input.id);
    const agora = new Date().toISOString();
    const novoLembrar = input.lembrarEm !== undefined ? input.lembrarEm : atual.lembrarEm;
    const mudouLembrar = input.lembrarEm !== undefined && input.lembrarEm !== atual.lembrarEm;

    db.prepare(
      `UPDATE lacos SET
        titulo = ?,
        modo = ?,
        texto = ?,
        itens_json = ?,
        cor_fita = ?,
        fixado = ?,
        lembrar_em = ?,
        notificado_em = ?,
        recorrencia = ?,
        intervalo_recorrencia = ?,
        oculto_ate = ?,
        chave_externa = ?,
        canal_origem = ?,
        updated_at = ?,
        sync_version = sync_version + 1,
        ordem = ?,
        tags_json = ?
       WHERE id = ? AND deleted_at IS NULL`
    ).run(
      input.titulo !== undefined ? input.titulo.trim() : atual.titulo,
      input.modo ?? atual.modo,
      input.texto !== undefined ? input.texto : atual.texto,
      JSON.stringify(input.itens !== undefined ? input.itens : atual.itens),
      input.corFita ?? atual.corFita,
      (input.fixado !== undefined ? input.fixado : atual.fixado) ? 1 : 0,
      novoLembrar,
      mudouLembrar
        ? null
        : input.notificadoEm !== undefined
          ? input.notificadoEm
          : atual.notificadoEm,
      input.recorrencia !== undefined ? input.recorrencia : atual.recorrencia,
      input.intervaloRecorrencia !== undefined
        ? Math.max(1, Math.floor(input.intervaloRecorrencia))
        : atual.intervaloRecorrencia,
      input.ocultoAte !== undefined ? input.ocultoAte : atual.ocultoAte,
      input.chaveExterna !== undefined ? input.chaveExterna : atual.chaveExterna,
      input.canalOrigem !== undefined ? input.canalOrigem : atual.canalOrigem,
      agora,
      input.ordem !== undefined ? input.ordem : atual.ordem,
      JSON.stringify(input.tags !== undefined ? normalizarListaTags(input.tags) : atual.tags),
      input.id
    );

    const editado = lerPorId(db, input.id);
    notificarJanelaAberta();
    return editado;
  } finally {
    db.close();
  }
}

export function mcpDesfazerLaco(id: string): LacoMcp {
  const db = abrirBanco();
  try {
    const atual = lerPorId(db, id);
    const agora = new Date();
    const agoraIso = agora.toISOString();

    if (atual.recorrencia) {
      const ciclo = calcularProximoCicloRecorrente(
        atual.recorrencia,
        atual.intervaloRecorrencia,
        atual.lembrarEm,
        agora
      );
      const itensReset = atual.itens.map((i) => ({ ...i, concluido: false }));
      db.prepare(
        `UPDATE lacos SET
          itens_json = ?,
          lembrar_em = ?,
          oculto_ate = ?,
          notificado_em = NULL,
          estado = 'ativo',
          desfeito_em = ?,
          updated_at = ?,
          sync_version = sync_version + 1
         WHERE id = ? AND deleted_at IS NULL`
      ).run(
        JSON.stringify(itensReset),
        ciclo.proximoLembrarEm,
        ciclo.ocultoAte,
        agoraIso,
        agoraIso,
        id
      );

      const reagendado = lerPorId(db, id);
      notificarJanelaAberta();
      return reagendado;
    }

    db.prepare(
      `UPDATE lacos SET
        estado = 'desfeito',
        desfeito_em = ?,
        updated_at = ?,
        sync_version = sync_version + 1
       WHERE id = ? AND deleted_at IS NULL`
    ).run(agoraIso, agoraIso, id);

    const desfeito = lerPorId(db, id);
    notificarJanelaAberta();
    return desfeito;
  } finally {
    db.close();
  }
}

export function mcpReamarrarLaco(id: string): LacoMcp {
  const db = abrirBanco();
  try {
    const agora = new Date().toISOString();
    db.prepare(
      `UPDATE lacos SET
        estado = 'ativo',
        oculto_ate = NULL,
        desfeito_em = NULL,
        updated_at = ?,
        sync_version = sync_version + 1
       WHERE id = ? AND deleted_at IS NULL`
    ).run(agora, id);
    const restaurado = lerPorId(db, id);
    notificarJanelaAberta();
    return restaurado;
  } finally {
    db.close();
  }
}

export function mcpExcluirLaco(id: string): { excluido: boolean } {
  const db = abrirBanco();
  try {
    const agora = new Date().toISOString();
    db.prepare(
      `UPDATE lacos SET deleted_at = ?, updated_at = ?, sync_version = sync_version + 1 WHERE id = ?`
    ).run(agora, agora, id);
    notificarJanelaAberta();
    return { excluido: true };
  } finally {
    db.close();
  }
}

// Tags: as em uso nos lacos unidas ao cadastro (tabela tags_cadastro, que guarda o icone e as
// tags sem laco). Banco anterior ao cadastro ainda nao tem a tabela: devolve so as em uso.
export interface TagMcp {
  nome: string;
  icone: string | null;
  lacosAtivos: number;
}

function temTabela(db: DatabaseSync, nome: string): boolean {
  const row = db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?`).get(nome);
  return row !== undefined;
}

export function mcpListarTags(): { total: number; tags: TagMcp[] } {
  const db = abrirBanco();
  try {
    const porChave = new Map<string, TagMcp>();
    const lacos = db
      .prepare(`SELECT tags_json, estado FROM lacos WHERE deleted_at IS NULL`)
      .all() as unknown as Array<{ tags_json: string | null; estado: string }>;
    for (const laco of lacos) {
      for (const nome of lerTagsJson(laco.tags_json)) {
        const chave = chaveTag(nome);
        if (!chave) continue;
        const atual = porChave.get(chave) ?? { nome, icone: null, lacosAtivos: 0 };
        if (laco.estado === 'ativo') atual.lacosAtivos += 1;
        porChave.set(chave, atual);
      }
    }
    if (temTabela(db, 'tags_cadastro')) {
      const cadastro = db
        .prepare(`SELECT chave, nome, icone FROM tags_cadastro WHERE deleted_at IS NULL`)
        .all() as unknown as Array<{ chave: string; nome: string; icone: string | null }>;
      for (const tag of cadastro) {
        const atual = porChave.get(tag.chave);
        porChave.set(tag.chave, { nome: tag.nome, icone: tag.icone ?? null, lacosAtivos: atual?.lacosAtivos ?? 0 });
      }
    }
    const tags = [...porChave.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    return { total: tags.length, tags };
  } finally {
    db.close();
  }
}

export type ResumoHojeMcp = ReturnType<typeof mcpResumoHoje>;

/** Repositório do servidor local: as funções síncronas acima sobre o SQLite do app. */
export function criarRepositorioSqlite(): RepositorioLembretes {
  return {
    resumoHoje: mcpResumoHoje,
    listarTodos: mcpListarTodos,
    criarOuAtualizarLaco: mcpCriarOuAtualizarLaco,
    atualizarLaco: mcpAtualizarLaco,
    desfazerLaco: mcpDesfazerLaco,
    reamarrarLaco: mcpReamarrarLaco,
    excluirLaco: mcpExcluirLaco,
    listarTags: mcpListarTags,
    listarPastas: mcpListarPastas,
    resolverPasta: mcpResolverPasta,
    criarPasta: mcpCriarPasta,
    renomearPasta: mcpRenomearPasta,
    apagarPasta: mcpApagarPasta,
    moverLacoParaPasta: mcpMoverLacoParaPasta,
  };
}
