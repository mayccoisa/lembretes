import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { criarFila } from '../src/fila.mjs';
import {
  STATUS, podeTransitar, validarEntrada, caminhoAudio, MAX_TENTATIVAS, MENSAGEM_COTA_ESGOTADA, LIMITE_GRATUITO_MES,
  mesReferencia, cotaEsgotada, planoDe,
} from '../src/contrato.mjs';

const agora = new Date('2026-11-28T12:00:00Z');

function montar({ duracao = 10, texto = 'olá mundo', falhaTranscricao = false, plano = null, usadas = {} } = {}) {
  const docs = new Map();
  const assinaturas = new Map(plano ? [['u1', plano]] : []);
  const uso = new Map([['u1', { ...usadas }]]);
  const audios = new Set();
  const historico = [];
  const repositorio = {
    async reivindicar(id) {
      const d = docs.get(id);
      if (!d || d.status !== STATUS.NA_FILA) return null;
      d.tentativas = (d.tentativas ?? 0) + 1;
      d.status = STATUS.TRANSCREVENDO;
      historico.push([id, STATUS.TRANSCREVENDO]);
      return { ...d };
    },
    async atualizar(id, campos) {
      const d = docs.get(id);
      assert.ok(podeTransitar(d.status, campos.status ?? d.status) || campos.status === d.status, `${d.status} para ${campos.status}`);
      Object.assign(d, campos);
      if (campos.status) historico.push([id, campos.status]);
    },
    async listarPorStatus(status) {
      return [...docs].filter(([, d]) => d.status === status).map(([id, d]) => ({ id, dados: { ...d } }));
    },
    async apagar(id) { docs.delete(id); },
    async cotaDoMes(uid, mes) {
      return { plano: planoDe(assinaturas.get(uid)), usadas: uso.get(uid)?.[mes] ?? 0 };
    },
    async concluir(id, campos, { uid, mes }) {
      await repositorio.atualizar(id, campos);
      const meses = uso.get(uid) ?? {};
      meses[mes] = (meses[mes] ?? 0) + 1;
      uso.set(uid, meses);
    },
  };
  const armazenamento = {
    async baixar(caminho) { if (!audios.has(caminho)) throw new Error('não existe'); },
    async apagar(caminho) { audios.delete(caminho); },
  };
  const motor = {
    async duracao() { return duracao; },
    async converter() {},
    async transcrever() { if (falhaTranscricao) throw new Error('GPU'); return ` ${texto} `; },
  };
  return { docs, audios, historico, uso, repositorio, armazenamento, motor };
}

function enfileirar(ctx, id, extras = {}) {
  const caminho = caminhoAudio('u1', id, 'webm');
  ctx.audios.add(caminho);
  ctx.docs.set(id, { uid: 'u1', status: STATUS.NA_FILA, caminhoAudio: caminho, duracaoDeclarada: 8, criadoEm: agora, atualizadoEm: agora, ...extras });
}

async function fila(ctx) {
  return criarFila({ ...ctx, pastaTemp: await mkdtemp(join(tmpdir(), 'fila-')), relogio: () => agora });
}

test('transição na_fila, transcrevendo, pronta grava o texto e apaga o áudio', async () => {
  const ctx = montar();
  enfileirar(ctx, 'a1');
  assert.equal(await (await fila(ctx)).processar('a1'), STATUS.PRONTA);
  const d = ctx.docs.get('a1');
  assert.equal(d.texto, 'olá mundo');
  assert.equal(d.duracaoReal, 10);
  assert.deepEqual(ctx.historico, [['a1', 'transcrevendo'], ['a1', 'pronta']]);
  assert.equal(ctx.audios.size, 0);
});

test('entrada já pega por outra execução é ignorada', async () => {
  const ctx = montar();
  enfileirar(ctx, 'a1', { status: STATUS.PRONTA });
  assert.equal(await (await fila(ctx)).processar('a1'), null);
});

test('recusa duração real acima de 2 minutos com erro claro e apaga o áudio', async () => {
  const ctx = montar({ duracao: 150 });
  enfileirar(ctx, 'a1');
  assert.equal(await (await fila(ctx)).processar('a1'), STATUS.ERRO);
  assert.match(ctx.docs.get('a1').erro, /150 s e o limite é de 2 minutos/);
  assert.equal(ctx.audios.size, 0);
});

test('recusa duração declarada acima de 2 minutos antes de baixar', async () => {
  assert.match(validarEntrada('a1', { uid: 'u1', caminhoAudio: 'transcricoes/u1/a1.webm', duracaoDeclarada: 121 }), /limite/);
  assert.match(validarEntrada('a1', { uid: 'u1', caminhoAudio: 'transcricoes/u2/a1.webm', duracaoDeclarada: 10 }), /não pertence/);
  assert.equal(validarEntrada('a1', { uid: 'u1', caminhoAudio: 'transcricoes/u1/a1.webm', duracaoDeclarada: 120 }), null);
});

test('falha do motor vira erro, sem texto, e o áudio some', async () => {
  const ctx = montar({ falhaTranscricao: true });
  enfileirar(ctx, 'a1');
  assert.equal(await (await fila(ctx)).processar('a1'), STATUS.ERRO);
  assert.equal(ctx.docs.get('a1').texto, undefined);
  assert.equal(ctx.audios.size, 0);
});

test('retomada devolve à fila o que ficou em transcrevendo e encerra no teto de tentativas', async () => {
  const ctx = montar();
  enfileirar(ctx, 'presa', { status: STATUS.TRANSCREVENDO, tentativas: 1 });
  enfileirar(ctx, 'teimosa', { status: STATUS.TRANSCREVENDO, tentativas: MAX_TENTATIVAS });
  const f = await fila(ctx);
  assert.deepEqual(await f.retomar(), ['presa']);
  assert.equal(ctx.docs.get('presa').status, STATUS.NA_FILA);
  assert.equal(ctx.docs.get('teimosa').status, STATUS.ERRO);
  assert.equal(await f.processar('presa'), STATUS.PRONTA);
  assert.equal(ctx.docs.get('presa').tentativas, 2);
});

test('limpeza apaga prontas e erros com mais de 24 h e preserva o resto', async () => {
  const ctx = montar();
  const antigo = new Date(agora.getTime() - 25 * 3600_000);
  enfileirar(ctx, 'velha', { status: STATUS.PRONTA, atualizadoEm: antigo });
  enfileirar(ctx, 'nova', { status: STATUS.PRONTA, atualizadoEm: agora });
  enfileirar(ctx, 'fila', { status: STATUS.NA_FILA, atualizadoEm: antigo });
  assert.deepEqual(await (await fila(ctx)).limpar(), ['velha']);
  assert.deepEqual([...ctx.docs.keys()].sort(), ['fila', 'nova']);
});

test('estados finais não transitam', () => {
  assert.equal(podeTransitar(STATUS.PRONTA, STATUS.NA_FILA), false);
  assert.equal(podeTransitar(STATUS.NA_FILA, STATUS.PRONTA), false);
});

test('mês de referência em UTC e cota do plano', () => {
  assert.equal(mesReferencia(new Date('2026-02-01T01:00:00Z')), '2026-02');
  assert.equal(mesReferencia(new Date('2026-12-31T23:59:59Z')), '2026-12');
  assert.equal(LIMITE_GRATUITO_MES, 10);
  assert.equal(cotaEsgotada(undefined, 9), false);
  assert.equal(cotaEsgotada('gratuito', 10), true);
  assert.equal(cotaEsgotada('ilimitado', 500), false);
});

test('pronta soma 1 no uso do mês corrente', async () => {
  const ctx = montar({ usadas: { '2026-11': 3 } });
  enfileirar(ctx, 'a1');
  assert.equal(await (await fila(ctx)).processar('a1'), STATUS.PRONTA);
  assert.equal(ctx.uso.get('u1')['2026-11'], 4);
});

test('gratuito com 10 no mês vai para erro, apaga o áudio e não gasta cota', async () => {
  const ctx = montar({ usadas: { '2026-11': 10, '2026-10': 2 } });
  enfileirar(ctx, 'a1');
  assert.equal(await (await fila(ctx)).processar('a1'), STATUS.ERRO);
  assert.equal(ctx.docs.get('a1').erro, MENSAGEM_COTA_ESGOTADA);
  assert.equal(ctx.audios.size, 0);
  assert.equal(ctx.uso.get('u1')['2026-11'], 10);
});

test('gratuito com 9 no mês transcreve; o seguinte da fila já é recusado', async () => {
  const ctx = montar({ usadas: { '2026-11': 9 } });
  enfileirar(ctx, 'a1');
  enfileirar(ctx, 'a2');
  const f = await fila(ctx);
  assert.equal(await f.processar('a1'), STATUS.PRONTA);
  assert.equal(await f.processar('a2'), STATUS.ERRO);
  assert.equal(ctx.uso.get('u1')['2026-11'], 10);
});

test('ilimitado transcreve mesmo com 50 no mês', async () => {
  const ctx = montar({ plano: 'ilimitado', usadas: { '2026-11': 50 } });
  enfileirar(ctx, 'a1');
  assert.equal(await (await fila(ctx)).processar('a1'), STATUS.PRONTA);
  assert.equal(ctx.uso.get('u1')['2026-11'], 51);
});

test('erro de transcrição não gasta cota', async () => {
  const ctx = montar({ falhaTranscricao: true, usadas: { '2026-11': 5 } });
  enfileirar(ctx, 'a1');
  assert.equal(await (await fila(ctx)).processar('a1'), STATUS.ERRO);
  assert.equal(ctx.uso.get('u1')['2026-11'], 5);
});
