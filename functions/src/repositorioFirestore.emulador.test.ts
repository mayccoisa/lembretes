// @vitest-environment node
/**
 * Fatias 3 e 4 do docs/plano-mcp-nuvem.md contra o emulador do Firestore: os mesmos casos de
 * mcp/contrato/casos/*.json que o SQLite e o Rust rodam, com a semente.sql levada para a conta.
 * Fora o que a P5 tira (excluir_laco não existe no remoto), o texto devolvido tem de ser idêntico.
 *
 * O id do laço no Firestore é UUID (remotoSchema); os ids legíveis da semente ("l-hoje-tarde")
 * viram UUIDs fixos na ida e voltam no texto obtido antes da comparação.
 *
 * Roda só com o emulador de pé: npm run test:emulador (ou FIRESTORE_EMULATOR_HOST definido).
 */
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { deleteApp, initializeApp, type App } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chamarCaso, fixarAgora, lerArquivosCasos, normalizarVolateis, prepararBanco } from '../../mcp/contrato/apoio';
import type { Laco } from '../../src/contracts/laco';
import { paraRemoto, remotoSchema } from '../../src/contracts/remoto';
import { pastaRemotaSchema, vinculoRemotoSchema } from '../../src/services/pastasContaService';
import { criarRepositorioFirestore } from './repositorioFirestore';
import { criarServidorDaConta } from './servidorConta';

const EMULADOR = process.env.FIRESTORE_EMULATOR_HOST;
const PROJETO = 'demo-lembretes';
const CONTA_A = 'conta-a';
const CONTA_B = 'conta-b';

/** P5: o remoto não registra excluir_laco. */
const FERRAMENTAS_FORA_DO_REMOTO = new Set(['excluir_laco']);
/** Casos que só fazem sentido depois de um excluir_laco do mesmo arquivo (P5). */
const CASOS_QUE_DEPENDEM_DE_EXCLUIR = new Set([
  'escrita.json · listar prova que o excluido sumiu',
  'escrita.json · resumo de hoje le data so e data com espaco',
]);

/**
 * A conta não guarda notificadoEm (é do PC, que notifica; o app zera ao aplicar o laço remoto):
 * o laço lido do Firestore sempre traz null. O esperado do SQLite passa pelo mesmo corte.
 */
function semNotificadoEm(texto: string): string {
  return texto.replace(/"notificadoEm":"[^"]*"/g, '"notificadoEm":null');
}

const uuidDe = (indice: number) => `00000000-0000-4000-8000-${indice.toString(16).padStart(12, '0')}`;

interface LinhaLaco {
  id: string; titulo: string; modo: Laco['modo']; texto: string; itens_json: string; cor_fita: Laco['corFita'];
  imagem_url: string | null; imagem_nome: string | null; fixado: number; lembrar_em: string | null;
  notificado_em: string | null; recorrencia: Laco['recorrencia']; intervalo_recorrencia: number | null;
  oculto_ate: string | null; chave_externa: string | null; canal_origem: string | null; estado: Laco['estado'];
  desfeito_em: string | null; created_at: string; updated_at: string; deleted_at: string | null; sync_version: number;
  ordem: string | null; tags_json: string | null; pasta_id: string | null;
}

async function limparEmulador(): Promise<void> {
  const r = await fetch(`http://${EMULADOR}/emulator/v1/projects/${PROJETO}/databases/(default)/documents`, { method: 'DELETE' });
  if (!r.ok) throw new Error(`Falha ao limpar o emulador: ${r.status}`);
}

/** Aplica a semente.sql num SQLite temporário e copia laços, pastas e vínculos para a conta. */
async function semearConta(db: Firestore, uid: string, caminho: string, semente: string): Promise<Map<string, string>> {
  prepararBanco(caminho, semente);
  const sqlite = new DatabaseSync(caminho);
  const linhas = sqlite.prepare(`SELECT id, titulo, modo, texto, itens_json, cor_fita, imagem_url, imagem_nome, fixado,
    lembrar_em, notificado_em, recorrencia, intervalo_recorrencia, oculto_ate, chave_externa, canal_origem, estado,
    desfeito_em, created_at, updated_at, deleted_at, sync_version, ordem, tags_json, pasta_id FROM lacos ORDER BY rowid`).all() as unknown as LinhaLaco[];
  const pastas = sqlite.prepare(`SELECT id, nome, ordem, created_at, updated_at, deleted_at FROM pastas`).all() as unknown as Array<Record<string, string | null>>;
  sqlite.close();

  // UUIDs na ordem de inserção: o Firestore devolve por id e o SQLite desempata empate de updated_at pelo rowid.
  const ids = new Map(linhas.map((l, i) => [l.id, uuidDe(i + 1)]));
  const conta = db.collection('usuarios').doc(uid);
  const lote = db.batch();
  for (const l of linhas) {
    const laco: Laco = {
      id: ids.get(l.id)!, titulo: l.titulo, modo: l.modo, texto: l.texto, itens: JSON.parse(l.itens_json), corFita: l.cor_fita,
      imagemUrl: null, imagemNome: l.imagem_nome, fixado: Boolean(l.fixado), lembrarEm: l.lembrar_em, notificadoEm: null,
      recorrencia: l.recorrencia, intervaloRecorrencia: l.intervalo_recorrencia ?? 1, ocultoAte: l.oculto_ate,
      chaveExterna: l.chave_externa, canalOrigem: l.canal_origem, estado: l.estado, desfeitoEm: l.desfeito_em,
      createdAt: l.created_at, updatedAt: l.updated_at, deletedAt: l.deleted_at, syncVersion: l.sync_version,
      ordem: l.ordem, tags: l.tags_json ? JSON.parse(l.tags_json) : [], pastaId: null,
    };
    lote.set(conta.collection('lembretes').doc(laco.id), paraRemoto(laco, null));
    if (l.pasta_id) lote.set(conta.collection('lembretes_pasta').doc(laco.id), { pastaId: l.pasta_id, updatedAt: l.updated_at, deletedAt: null });
  }
  for (const p of pastas) {
    lote.set(conta.collection('pastas').doc(String(p.id)), { nome: p.nome, ordem: p.ordem, createdAt: p.created_at, updatedAt: p.updated_at, deletedAt: p.deleted_at });
  }
  await lote.commit();
  return ids;
}

function trocar(texto: string, pares: Array<[string, string]>): string {
  return pares.reduce((acc, [de, para]) => acc.split(de).join(para), texto);
}

/** Trecho em volta do primeiro caractere diferente: o texto inteiro não cabe na mensagem do vitest. */
function ondeDiverge(esperado: string, recebido: string): string {
  let i = 0;
  while (i < esperado.length && esperado[i] === recebido[i]) i += 1;
  return `diverge no caractere ${i}: esperado ...${esperado.slice(Math.max(0, i - 80), i + 60)}... recebido ...${recebido.slice(Math.max(0, i - 80), i + 60)}...`;
}

async function conectar(db: Firestore, uid: string): Promise<Client> {
  const [lado, outro] = InMemoryTransport.createLinkedPair();
  await criarServidorDaConta(db, uid).connect(outro);
  const client = new Client({ name: 'lembretes-contrato-firestore', version: '1.0.0' });
  await client.connect(lado);
  return client;
}

describe.skipIf(!EMULADOR)('repositório Firestore no emulador', () => {
  let app: App;
  let db: Firestore;
  const pastaTemp = mkdtempSync(path.join(tmpdir(), 'lembretes-firestore-'));

  beforeAll(() => {
    app = initializeApp({ projectId: PROJETO }, `contrato-${Date.now()}`);
    db = getFirestore(app);
  });

  afterAll(async () => {
    await deleteApp(app);
    rmSync(pastaTemp, { recursive: true, force: true });
  });

  for (const { arquivo, conteudo } of lerArquivosCasos()) {
    const nome = path.basename(arquivo, '.json');
    describe(`contrato · ${nome}.json`, () => {
      let client: Client;
      let soltar = () => {};
      let ida: Array<[string, string]> = [];
      let volta: Array<[string, string]> = [];

      it('semeia a conta com a semente do contrato', async () => {
        await limparEmulador();
        const ids = await semearConta(db, CONTA_A, path.join(pastaTemp, `${nome}.db`), conteudo.semente);
        // Id mais longo primeiro na ida: "l-hoje" nunca come o começo de "l-hoje-tarde".
        ida = [...ids].sort((a, b) => b[0].length - a[0].length);
        volta = [...ids].map(([legivel, uuid]) => [uuid, legivel]);
        soltar = fixarAgora(conteudo.agora);
        client = await conectar(db, CONTA_A);
      });

      for (const caso of conteudo.casos) {
        const fora = FERRAMENTAS_FORA_DO_REMOTO.has(caso.ferramenta) || CASOS_QUE_DEPENDEM_DE_EXCLUIR.has(`${nome}.json · ${caso.nome}`);
        it.skipIf(fora)(caso.nome, async () => {
          const entrada = JSON.parse(trocar(JSON.stringify(caso.entrada), ida));
          const obtido = await chamarCaso(client, { ...caso, entrada });
          expect(obtido.isError).toBe(caso.esperado!.isError);
          if ((caso.comparar ?? 'texto') === 'texto') {
            const recebido = normalizarVolateis(trocar(obtido.texto, volta), caso.volateis);
            const esperado = semNotificadoEm(normalizarVolateis(caso.esperado!.texto, caso.volateis));
            expect(recebido, ondeDiverge(esperado, recebido)).toBe(esperado);
          }
        });
      }

      it('todo documento gravado passa no contrato da conta', async () => {
        const conta = db.collection('usuarios').doc(CONTA_A);
        const [lacos, pastas, vinculos] = await Promise.all([
          conta.collection('lembretes').get(), conta.collection('pastas').get(), conta.collection('lembretes_pasta').get(),
        ]);
        for (const doc of lacos.docs) {
          const remoto = remotoSchema.parse(doc.data());
          expect(remoto.id).toBe(doc.id);
          // Pasta nunca dentro do laço.
          expect(Object.keys(doc.data())).not.toContain('pastaId');
        }
        for (const doc of pastas.docs) pastaRemotaSchema.parse(doc.data());
        for (const doc of vinculos.docs) vinculoRemotoSchema.parse(doc.data());
      });

      it('solta o relógio', async () => {
        await client.close();
        soltar();
      });
    });
  }

  describe('escrita', () => {
    it('sobe updatedAt, syncVersion e revisao a cada escrita e preserva a imagem', async () => {
      await limparEmulador();
      const repo = criarRepositorioFirestore(db, CONTA_A);
      const { laco } = await repo.criarOuAtualizarLaco({ titulo: 'Comprar pão' });
      const ref = db.collection('usuarios').doc(CONTA_A).collection('lembretes').doc(laco.id);
      const imagem = { id: uuidDe(99), hash: 'a'.repeat(64), extensao: 'png' };
      await ref.update({ imagem });
      const antes = remotoSchema.parse((await ref.get()).data());
      await new Promise((r) => setTimeout(r, 5));
      await repo.atualizarLaco({ id: laco.id, texto: 'integral' });
      const depois = remotoSchema.parse((await ref.get()).data());
      expect(depois.syncVersion).toBe(antes.syncVersion + 1);
      expect(Date.parse(depois.updatedAt)).toBeGreaterThan(Date.parse(antes.updatedAt));
      expect(depois.revisao).not.toBe(antes.revisao);
      expect(depois.imagem).toEqual(imagem);
      expect(depois.texto).toBe('integral');
    });

    it('conta escritas em mcp_limites e recusa a 61ª no mesmo minuto com a hora de liberar', async () => {
      await limparEmulador();
      const soltar = fixarAgora('2026-12-07T10:00:30');
      try {
        const repo = criarRepositorioFirestore(db, CONTA_A);
        await db.collection('mcp_limites').doc(CONTA_A).set({ minuto: new Date().toISOString().slice(0, 16), escritasMinuto: 60, dia: new Date().toISOString().slice(0, 10), escritasDia: 60 });
        await expect(repo.criarPasta('Mercado')).rejects.toThrow(/60 alteracoes por minuto.*10:01/);
        expect((await db.collection('usuarios').doc(CONTA_A).collection('pastas').get()).size).toBe(0);
      } finally {
        soltar();
      }
    });
  });

  describe('limite de uso', () => {
    const limite = () => db.collection('mcp_limites').doc(CONTA_A).get().then((d) => d.data());

    it('recusa a 1.001ª escrita do dia, mesmo num minuto novo', async () => {
      await limparEmulador();
      const soltar = fixarAgora('2026-12-07T10:00:30');
      try {
        const repo = criarRepositorioFirestore(db, CONTA_A);
        await db.collection('mcp_limites').doc(CONTA_A).set({ minuto: '2026-12-07T12:59', escritasMinuto: 3, dia: '2026-12-07', escritasDia: 1000 });
        await expect(repo.criarPasta('Mercado')).rejects.toThrow(/1000 alteracoes por dia.*21:00/);
      } finally {
        soltar();
      }
    });

    it('zera o contador do minuto na virada e soma no dia', async () => {
      await limparEmulador();
      const soltar = fixarAgora('2026-12-07T10:01:05');
      try {
        const repo = criarRepositorioFirestore(db, CONTA_A);
        await db.collection('mcp_limites').doc(CONTA_A).set({ minuto: '2026-12-07T13:00', escritasMinuto: 60, dia: '2026-12-07', escritasDia: 200 });
        await repo.criarPasta('Mercado');
        expect(await limite()).toMatchObject({ minuto: '2026-12-07T13:01', escritasMinuto: 1, dia: '2026-12-07', escritasDia: 201 });
      } finally {
        soltar();
      }
    });

    it('mover sem mudança e erro de validação não gastam cota', async () => {
      await limparEmulador();
      const repo = criarRepositorioFirestore(db, CONTA_A);
      const { laco } = await repo.criarOuAtualizarLaco({ titulo: 'Sem pasta' });
      expect((await limite())?.escritasDia).toBe(1);
      expect((await repo.moverLacoParaPasta(laco.id, null)).mudou).toBe(false);
      await expect(repo.criarPasta('   ')).rejects.toThrow();
      await repo.criarPasta('Casa');
      await expect(repo.criarPasta('casa')).rejects.toThrow(/ja usa esse nome/);
      await expect(repo.atualizarLaco({ id: uuidDe(404), titulo: 'x' })).rejects.toThrow('Laco nao encontrado');
      expect((await limite())?.escritasDia).toBe(2);
    });
  });

  describe('documento fora do contrato', () => {
    it('fica de fora das listagens e vira erro claro na leitura por id', async () => {
      await limparEmulador();
      const repo = criarRepositorioFirestore(db, CONTA_A);
      await repo.criarOuAtualizarLaco({ titulo: 'Bom', tags: ['casa'] });
      const ruim = uuidDe(77);
      await db.collection('usuarios').doc(CONTA_A).collection('lembretes').doc(ruim).set({ id: ruim, titulo: 42, deletedAt: null, estado: 'ativo' });
      expect((await repo.listarTodos()).map((l) => l.titulo)).toEqual(['Bom']);
      expect((await repo.resumoHoje()).totalAtivosVisiveis).toBe(1);
      expect((await repo.listarTags()).total).toBe(1);
      expect((await repo.listarPastas()).semPasta.lacosAtivos).toBe(1);
      expect((await repo.criarOuAtualizarLaco({ titulo: 'Outro' })).acao).toBe('criado');
      await expect(repo.atualizarLaco({ id: ruim, titulo: 'x' })).rejects.toThrow(/formato que o MCP nao reconhece/);
    });
  });

  describe('topo do grupo', () => {
    it('laço novo entra acima do menor ativo do grupo, ignorando Entrada, desfeito e o outro grupo', async () => {
      await limparEmulador();
      const repo = criarRepositorioFirestore(db, CONTA_A);
      const conta = db.collection('usuarios').doc(CONTA_A).collection('lembretes');
      const { laco: base } = await repo.criarOuAtualizarLaco({ titulo: 'Base' });
      const menor = base.ordem as string;
      const ruidos: Array<Record<string, unknown>> = [{ entrada: true }, { estado: 'desfeito' }, { fixado: true }];
      for (const [i, mudanca] of ruidos.entries()) {
        const { laco } = await repo.criarOuAtualizarLaco({ titulo: `Ruido ${i}` });
        await conta.doc(laco.id).update({ ordem: ' ' + menor, ...mudanca });
      }
      const { laco: novo } = await repo.criarOuAtualizarLaco({ titulo: 'Novo' });
      expect((novo.ordem as string) < menor).toBe(true);
      expect((novo.ordem as string) > ' ' + menor).toBe(true);
    });
  });

  describe('isolamento entre contas', () => {
    it('a conta A não lê nem altera laço ou pasta da conta B', async () => {
      await limparEmulador();
      const repoA = criarRepositorioFirestore(db, CONTA_A);
      const repoB = criarRepositorioFirestore(db, CONTA_B);
      const pastaB = await repoB.criarPasta('Segredo de B');
      const { laco: lacoB } = await repoB.criarOuAtualizarLaco({ titulo: 'Só de B', tags: ['b'] }, pastaB.id);
      await repoA.criarOuAtualizarLaco({ titulo: 'Só de A' });

      expect((await repoA.listarTodos()).map((l) => l.titulo)).toEqual(['Só de A']);
      expect((await repoA.listarPastas()).total).toBe(0);
      expect((await repoA.listarTags()).total).toBe(0);
      expect((await repoA.resumoHoje()).totalAtivosVisiveis).toBe(1);

      await expect(repoA.atualizarLaco({ id: lacoB.id, titulo: 'invadido' })).rejects.toThrow('Laco nao encontrado');
      await expect(repoA.desfazerLaco(lacoB.id)).rejects.toThrow('Laco nao encontrado');
      await expect(repoA.reamarrarLaco(lacoB.id)).rejects.toThrow('Laco nao encontrado');
      await expect(repoA.moverLacoParaPasta(lacoB.id, null)).rejects.toThrow('Laco nao encontrado');
      await expect(repoA.resolverPasta(pastaB.id)).rejects.toThrow('nao existe');
      await expect(repoA.renomearPasta(pastaB.id, 'x')).rejects.toThrow('nao existe');
      await expect(repoA.apagarPasta(pastaB.id)).rejects.toThrow('nao existe');
      // chaveExterna igual não atravessa a conta: cria um laço novo em A.
      const contaB = db.collection('usuarios').doc(CONTA_B);
      await contaB.collection('lembretes').doc(lacoB.id).update({ chaveExterna: 'mesma-chave' });
      expect((await repoA.criarOuAtualizarLaco({ titulo: 'Outro', chaveExterna: 'mesma-chave' })).acao).toBe('criado');

      const docB = remotoSchema.parse((await contaB.collection('lembretes').doc(lacoB.id).get()).data());
      expect(docB.titulo).toBe('Só de B');
      expect(docB.estado).toBe('ativo');
      expect(docB.syncVersion).toBe(1);
      expect((await contaB.collection('pastas').doc(pastaB.id).get()).data()?.deletedAt).toBeNull();
      expect((await repoB.listarTodos()).map((l) => l.pasta?.nome)).toEqual(['Segredo de B']);
    });

    it('recusa uid vazio ou com barra, que escaparia de usuarios/{uid}', () => {
      expect(() => criarRepositorioFirestore(db, '')).toThrow();
      expect(() => criarRepositorioFirestore(db, 'conta-a/lembretes')).toThrow();
    });
  });
});
