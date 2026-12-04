// @vitest-environment node
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const raiz = process.cwd();
let pastaTemp: string;

async function conectar(dbPath: string): Promise<Client> {
  const client = new Client({ name: 'lembretes-teste-pastas', version: '0.1.0' });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: ['--no-warnings', path.join(raiz, 'mcp', 'iniciar.mjs')],
      env: { ...process.env, LEMBRETES_DB_PATH: dbPath },
    })
  );
  return client;
}

async function chamarDados<T = any>(client: Client, nome: string, args: Record<string, unknown> = {}): Promise<T> {
  const resultado = await client.callTool({ name: nome, arguments: args });
  expect(resultado.isError, JSON.stringify(resultado.content)).not.toBe(true);
  return (resultado.structuredContent as { dados: T }).dados;
}

async function chamarErro(client: Client, nome: string, args: Record<string, unknown> = {}): Promise<string> {
  const resultado = await client.callTool({ name: nome, arguments: args });
  expect(resultado.isError).toBe(true);
  const conteudo = resultado.content as Array<{ text: string }>;
  return conteudo.map((c) => c.text).join(' ');
}

function lerLinha(dbPath: string, sql: string, ...params: string[]): any {
  const db = new DatabaseSync(dbPath);
  try {
    return db.prepare(sql).get(...params);
  } finally {
    db.close();
  }
}

beforeAll(() => {
  pastaTemp = mkdtempSync(path.join(tmpdir(), 'lembretes-mcp-pastas-'));
});

afterAll(() => {
  if (pastaTemp) rmSync(pastaTemp, { recursive: true, force: true });
});

describe('MCP do Lembretes · pastas (banco sem pasta_atualizada_em)', () => {
  let client: Client;
  let dbPath: string;

  beforeAll(async () => {
    dbPath = path.join(pastaTemp, 'sem-coluna.db');
    client = await conectar(dbPath);
  }, 30_000);

  afterAll(async () => {
    await client?.close();
  });

  it('descobre as 5 ferramentas de pasta e explica pasta no guia', async () => {
    const nomes = (await client.listTools()).tools.map((t) => t.name);
    expect(nomes).toEqual(
      expect.arrayContaining(['listar_pastas', 'criar_pasta', 'renomear_pasta', 'apagar_pasta', 'mover_laco_para_pasta'])
    );
    const apagar = (await client.listTools()).tools.find((t) => t.name === 'apagar_pasta');
    expect(apagar?.annotations?.destructiveHint).toBe(true);
    const guia = await chamarDados(client, 'entender_lembretes');
    expect(guia.guia).toContain('mover_laco_para_pasta');
  });

  it('migra o banco novo para a versao 6 com a tabela pastas', () => {
    expect(lerLinha(dbPath, 'PRAGMA user_version').user_version).toBe(6);
    expect(lerLinha(dbPath, "SELECT COUNT(*) AS n FROM pragma_table_info('lacos') WHERE name = 'pasta_id'").n).toBe(1);
  });

  it('cria pasta, recusa nome vazio, longo e repetido sem caixa e acento', async () => {
    const casa = await chamarDados(client, 'criar_pasta', { nome: '  Casa   de  Praia ' });
    expect(casa.nome).toBe('Casa de Praia');
    expect(casa.lacosAtivos).toBe(0);

    expect(await chamarErro(client, 'criar_pasta', { nome: '   ' })).toContain('Dê um nome');
    expect(await chamarErro(client, 'criar_pasta', { nome: 'x'.repeat(41) })).toContain('40 caracteres');
    const repetido = await chamarErro(client, 'criar_pasta', { nome: 'CÁSA DE PRAIA' });
    expect(repetido).toContain('Já existe uma pasta com esse nome');
    expect(repetido).toContain(casa.id);
  });

  it('cria laco ja na pasta e devolve pasta {id, nome}; laco sem pasta vem com null', async () => {
    const trabalho = await chamarDados(client, 'criar_pasta', { nome: 'Trabalho' });
    const r = await chamarDados(client, 'criar_ou_atualizar_laco', { titulo: 'Revisar PR', pasta: 'trabalho' });
    expect(r.laco.pasta).toEqual({ id: trabalho.id, nome: 'Trabalho' });

    const solto = await chamarDados(client, 'criar_ou_atualizar_laco', { titulo: 'Comprar pao' });
    expect(solto.laco.pasta).toBeNull();

    expect(await chamarErro(client, 'criar_ou_atualizar_laco', { titulo: 'X', pasta: 'Inexistente' })).toContain(
      'nao existe'
    );
  });

  it('criar_ou_atualizar_laco por chaveExterna move de pasta so quando pasta vem informada', async () => {
    await chamarDados(client, 'criar_pasta', { nome: 'Mercado' });
    const r1 = await chamarDados(client, 'criar_ou_atualizar_laco', {
      titulo: 'Leite',
      chaveExterna: 'teste:leite',
      pasta: 'Mercado',
    });
    const r2 = await chamarDados(client, 'criar_ou_atualizar_laco', { titulo: 'Leite integral', chaveExterna: 'teste:leite' });
    expect(r2.acao).toBe('atualizado');
    expect(r2.laco.pasta?.nome).toBe('Mercado');
    const r3 = await chamarDados(client, 'criar_ou_atualizar_laco', {
      titulo: 'Leite integral',
      chaveExterna: 'teste:leite',
      pasta: null,
    });
    expect(r3.laco.id).toBe(r1.laco.id);
    expect(r3.laco.pasta).toBeNull();
  });

  it('move laco entre pastas, tira com null, sobe sync_version e nao mexe quando ja esta la', async () => {
    const { laco } = await chamarDados(client, 'criar_ou_atualizar_laco', { titulo: 'Pagar luz' });
    const antes = laco.syncVersion;

    const m1 = await chamarDados(client, 'mover_laco_para_pasta', { id: laco.id, pasta: 'Casa de Praia' });
    expect(m1.mudou).toBe(true);
    expect(m1.laco.pasta.nome).toBe('Casa de Praia');
    expect(m1.laco.syncVersion).toBe(antes + 1);
    expect(m1.laco.updatedAt >= laco.updatedAt).toBe(true);

    const repetido = await chamarDados(client, 'mover_laco_para_pasta', { id: laco.id, pasta: m1.laco.pasta.id });
    expect(repetido.mudou).toBe(false);
    expect(repetido.laco.syncVersion).toBe(antes + 1);

    const m2 = await chamarDados(client, 'mover_laco_para_pasta', { id: laco.id, pasta: 'TRABALHO' });
    expect(m2.laco.pasta.nome).toBe('Trabalho');

    const m3 = await chamarDados(client, 'mover_laco_para_pasta', { id: laco.id, pasta: null });
    expect(m3.laco.pasta).toBeNull();

    expect(await chamarErro(client, 'mover_laco_para_pasta', { id: 'nao-existe', pasta: 'Trabalho' })).toContain(
      'Laco nao encontrado'
    );
    const inexistente = await chamarErro(client, 'mover_laco_para_pasta', { id: laco.id, pasta: 'Trab' });
    expect(inexistente).toContain('nao existe');
    expect(inexistente).toContain('Talvez');
    expect(inexistente).toContain('criar_pasta');
  });

  it('filtra listar_lacos por pasta (nome ou id) e por Sem pasta', async () => {
    const pastas = await chamarDados(client, 'listar_pastas');
    const trabalho = pastas.pastas.find((p: any) => p.nome === 'Trabalho');

    const porNome = await chamarDados(client, 'listar_lacos', { pasta: 'trabalho' });
    expect(porNome.total).toBe(1);
    expect(porNome.lacos[0].titulo).toBe('Revisar PR');
    const porId = await chamarDados(client, 'listar_lacos', { pasta: trabalho.id });
    expect(porId.total).toBe(1);

    const sem = await chamarDados(client, 'listar_lacos', { semPasta: true });
    expect(sem.lacos.every((l: any) => l.pasta === null)).toBe(true);
    expect(sem.lacos.map((l: any) => l.titulo)).toEqual(expect.arrayContaining(['Comprar pao', 'Pagar luz']));

    expect(await chamarErro(client, 'listar_lacos', { pasta: 'Trabalho', semPasta: true })).toContain('nao os dois');
    expect(await chamarErro(client, 'listar_lacos', { pasta: 'Viagem' })).toContain('nao existe');
  });

  it('listar_pastas conta lacos ativos por pasta e os Sem pasta, na ordem do nome', async () => {
    const r = await chamarDados(client, 'listar_pastas');
    expect(r.pastas.map((p: any) => p.nome)).toEqual(['Casa de Praia', 'Mercado', 'Trabalho']);
    expect(r.pastas.find((p: any) => p.nome === 'Trabalho').lacosAtivos).toBe(1);
    expect(r.pastas.find((p: any) => p.nome === 'Casa de Praia').lacosAtivos).toBe(0);
    expect(r.semPasta.lacosAtivos).toBe(3);
  });

  it('renomeia pasta mantendo os lacos e recusa nome de outra pasta', async () => {
    const r = await chamarDados(client, 'renomear_pasta', { pasta: 'Trabalho', novoNome: 'Escritório' });
    expect(r.nomeAnterior).toBe('Trabalho');
    expect(r.nome).toBe('Escritório');
    expect(r.lacosAtivos).toBe(1);
    const lista = await chamarDados(client, 'listar_lacos', { pasta: 'escritorio' });
    expect(lista.lacos[0].pasta.nome).toBe('Escritório');

    const so_caixa = await chamarDados(client, 'renomear_pasta', { pasta: 'escritorio', novoNome: 'ESCRITÓRIO' });
    expect(so_caixa.nome).toBe('ESCRITÓRIO');

    expect(await chamarErro(client, 'renomear_pasta', { pasta: 'ESCRITÓRIO', novoNome: 'mercado' })).toContain(
      'Já existe'
    );
  });

  it('apaga pasta, devolve os lacos para Sem pasta e nunca apaga laco', async () => {
    const { laco } = await chamarDados(client, 'criar_ou_atualizar_laco', { titulo: 'Arroz', pasta: 'Mercado' });
    const antes = await chamarDados(client, 'listar_lacos', { visao: 'todos' });

    const r = await chamarDados(client, 'apagar_pasta', { pasta: 'mercado' });
    expect(r.pastaApagada.nome).toBe('Mercado');
    expect(r.lacosDevolvidosParaSemPasta).toBe(1);

    const depois = await chamarDados(client, 'listar_lacos', { visao: 'todos' });
    expect(depois.total).toBe(antes.total);
    const arroz = depois.lacos.find((l: any) => l.id === laco.id);
    expect(arroz.pasta).toBeNull();
    expect(arroz.syncVersion).toBe(laco.syncVersion + 1);
    expect(lerLinha(dbPath, 'SELECT pasta_id FROM lacos WHERE id = ?', laco.id).pasta_id).toBeNull();
    const pastaRow = lerLinha(dbPath, 'SELECT deleted_at FROM pastas WHERE id = ?', r.pastaApagada.id);
    expect(pastaRow.deleted_at).toBeTruthy();

    expect(await chamarErro(client, 'mover_laco_para_pasta', { id: laco.id, pasta: r.pastaApagada.id })).toContain(
      'foi apagada'
    );
    const nomes = (await chamarDados(client, 'listar_pastas')).pastas.map((p: any) => p.nome);
    expect(nomes).not.toContain('Mercado');
    // Nome de pasta apagada fica livre de novo.
    await chamarDados(client, 'criar_pasta', { nome: 'Mercado' });
  });

  it('nome ambiguo (duas pastas com a mesma chave vindas da sincronia) pede o id', async () => {
    const agora = new Date().toISOString();
    const db = new DatabaseSync(dbPath);
    db.prepare(
      `INSERT INTO pastas (id, nome, ordem, created_at, updated_at, deleted_at) VALUES ('dup-1', 'Ideias', NULL, ?, ?, NULL), ('dup-2', 'IDEIAS', NULL, ?, ?, NULL)`
    ).run(agora, agora, agora, agora);
    db.close();
    const erro = await chamarErro(client, 'listar_lacos', { pasta: 'ideias' });
    expect(erro).toContain('2 pastas');
    expect(erro).toContain('dup-1');
    expect(erro).toContain('id da pasta');
    const porId = await chamarDados(client, 'listar_lacos', { pasta: 'dup-2' });
    expect(porId.total).toBe(0);
  });
});

describe('MCP do Lembretes · pastas (banco com pasta_atualizada_em da migracao 007)', () => {
  let client: Client;
  let dbPath: string;

  beforeAll(async () => {
    dbPath = path.join(pastaTemp, 'com-coluna.db');
    client = await conectar(dbPath);
    await chamarDados(client, 'listar_pastas');
    const db = new DatabaseSync(dbPath);
    db.exec('ALTER TABLE lacos ADD COLUMN pasta_atualizada_em TEXT; PRAGMA user_version = 7;');
    db.close();
  }, 30_000);

  afterAll(async () => {
    await client?.close();
  });

  it('grava pasta_atualizada_em ao criar na pasta, mover, tirar e apagar a pasta', async () => {
    const pasta = await chamarDados(client, 'criar_pasta', { nome: 'Saúde' });
    const criado = await chamarDados(client, 'criar_ou_atualizar_laco', { titulo: 'Consulta', pasta: 'saude' });
    const c1 = lerLinha(dbPath, 'SELECT pasta_id, pasta_atualizada_em FROM lacos WHERE id = ?', criado.laco.id);
    expect(c1.pasta_id).toBe(pasta.id);
    expect(c1.pasta_atualizada_em).toBeTruthy();

    const solto = await chamarDados(client, 'criar_ou_atualizar_laco', { titulo: 'Sem lugar' });
    expect(lerLinha(dbPath, 'SELECT pasta_atualizada_em FROM lacos WHERE id = ?', solto.laco.id).pasta_atualizada_em).toBeNull();

    const movido = await chamarDados(client, 'mover_laco_para_pasta', { id: solto.laco.id, pasta: pasta.id });
    const m = lerLinha(dbPath, 'SELECT pasta_atualizada_em, updated_at FROM lacos WHERE id = ?', solto.laco.id);
    expect(m.pasta_atualizada_em).toBe(m.updated_at);
    expect(movido.laco.pasta.nome).toBe('Saúde');

    await chamarDados(client, 'mover_laco_para_pasta', { id: criado.laco.id, pasta: null });
    const tirado = lerLinha(dbPath, 'SELECT pasta_id, pasta_atualizada_em FROM lacos WHERE id = ?', criado.laco.id);
    expect(tirado.pasta_id).toBeNull();
    expect(tirado.pasta_atualizada_em > c1.pasta_atualizada_em).toBe(true);

    const apagada = await chamarDados(client, 'apagar_pasta', { pasta: 'Saúde' });
    expect(apagada.lacosDevolvidosParaSemPasta).toBe(1);
    const final = lerLinha(dbPath, 'SELECT pasta_id, pasta_atualizada_em, updated_at FROM lacos WHERE id = ?', solto.laco.id);
    expect(final.pasta_id).toBeNull();
    expect(final.pasta_atualizada_em).toBe(final.updated_at);
    expect(lerLinha(dbPath, 'PRAGMA user_version').user_version).toBe(7);
  });
});
