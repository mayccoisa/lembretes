import { beforeEach, describe, expect, it, vi } from 'vitest';

const fb = vi.hoisted(() => ({
  setDoc: vi.fn(),
  snapshots: new Map<string, (s: unknown) => void>(),
}));

vi.mock('firebase/firestore', () => ({
  collection: (_banco: unknown, ...partes: string[]) => partes.join('/'),
  doc: (colecao: string, id: string) => `${colecao}/${id}`,
  setDoc: fb.setDoc,
  onSnapshot: (colecao: string, aoMudar: (s: unknown) => void) => {
    fb.snapshots.set(colecao.split('/').at(-1)!, aoMudar);
    return () => {};
  },
}));
vi.mock('./sincronizacaoService', () => ({ recursos: () => ({ banco: {}, storage: {} }) }));

import type { TagCadastrada } from '../contracts/cadastroTags';
import {
  apagarTagConta, chavePendentesTags, encerrarTagsConta, estadoTagsConta, iniciarTagsConta, listarTagsConta,
  planejarSubidaLocal, renomearTagConta, salvarTagConta,
} from './tagsContaService';

const T1 = '2026-12-01T10:00:00.000Z';
const T2 = '2026-12-02T10:00:00.000Z';

function emitir(docs: Array<{ id: string; dados: unknown; tipo?: string }>) {
  fb.snapshots.get('tags')?.({
    docChanges: () => docs.map(({ id, dados, tipo }) => ({ type: tipo ?? 'added', doc: { id, data: () => dados } })),
  });
}

const esperar = () => new Promise((ok) => setTimeout(ok, 10));
const tag = (nome: string, icone: string | null, updatedAt = T1, deletedAt: string | null = null): TagCadastrada => ({
  chave: nome.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(),
  nome, icone, createdAt: T1, updatedAt, deletedAt,
});

async function abrir(locais: TagCadastrada[] = [], aoMudar = vi.fn()) {
  const pronto = iniciarTagsConta('u1', { aoMudar }, () => locais);
  emitir([{ id: 'casa', dados: { nome: 'casa', icone: 'casa', createdAt: T1, updatedAt: T1, deletedAt: null } }]);
  await pronto;
  await esperar();
  return aoMudar;
}

function enviados(): Array<{ caminho: string; dados: Record<string, unknown> }> {
  return fb.setDoc.mock.calls.map(([caminho, dados]) => ({ caminho, dados }));
}

describe('cadastro de tags na conta', () => {
  beforeEach(() => {
    encerrarTagsConta();
    localStorage.clear();
    fb.setDoc.mockReset().mockResolvedValue(undefined);
    fb.snapshots.clear();
  });

  it('lê a coleção e descarta documento fora da forma ou com nome que não bate com a chave', async () => {
    const pronto = iniciarTagsConta('u1', { aoMudar: vi.fn() });
    emitir([
      { id: 'casa', dados: { nome: 'casa', icone: 'casa', createdAt: T1, updatedAt: T1, deletedAt: null } },
      { id: 'longa', dados: { nome: 'x'.repeat(25), icone: null, createdAt: T1, updatedAt: T1, deletedAt: null } },
      { id: 'outra', dados: { nome: 'trabalho', icone: null, createdAt: T1, updatedAt: T1, deletedAt: null } },
      { id: 'velha', dados: { nome: 'velha', icone: null, createdAt: T1, updatedAt: T1, deletedAt: T1 } },
    ]);
    await pronto;
    expect((await listarTagsConta()).map((item) => item.nome)).toEqual(['casa']);
  });

  it('salvar grava o documento pela chave e sai da fila quando o Firestore confirma', async () => {
    await abrir();
    await salvarTagConta('saúde', 'coracao');
    await esperar();
    expect(enviados().at(-1)?.caminho).toBe('usuarios/u1/tags/saude');
    expect(enviados().at(-1)?.dados).toMatchObject({ nome: 'saúde', icone: 'coracao', deletedAt: null });
    expect(estadoTagsConta()).toEqual({ pendentes: 0, falhou: false });
    expect(localStorage.getItem(chavePendentesTags('u1'))).toBeNull();
  });

  it('falha do Firestore deixa a tag na fila guardada e o estado visível', async () => {
    await abrir();
    fb.setDoc.mockRejectedValue(new Error('offline'));
    await salvarTagConta('mercado', null);
    await esperar();
    expect(estadoTagsConta()).toEqual({ pendentes: 1, falhou: true });
    expect(JSON.parse(localStorage.getItem(chavePendentesTags('u1'))!)[0].chave).toBe('mercado');
  });

  it('pendente guardada volta ao abrir de novo e vence o que vem da conta', async () => {
    localStorage.setItem(chavePendentesTags('u1'), JSON.stringify([tag('casa', 'estrela', T2)]));
    await abrir();
    expect((await listarTagsConta())[0].icone).toBe('estrela');
    expect(enviados().some((item) => item.caminho === 'usuarios/u1/tags/casa')).toBe(true);
  });

  it('apagar é soft delete: grava deletedAt e não remove o documento', async () => {
    await abrir();
    await apagarTagConta('Casa');
    expect(enviados().at(-1)?.dados.deletedAt).toEqual(expect.any(String));
    expect(await listarTagsConta()).toEqual([]);
  });

  it('renomear apaga a origem e leva o ícone ao destino', async () => {
    await abrir();
    await renomearTagConta('casa', 'lar');
    const porCaminho = new Map(enviados().map((item) => [item.caminho, item.dados]));
    expect(porCaminho.get('usuarios/u1/tags/casa')?.deletedAt).toEqual(expect.any(String));
    expect(porCaminho.get('usuarios/u1/tags/lar')).toMatchObject({ nome: 'lar', icone: 'casa', deletedAt: null });
  });

  it('ao entrar, o cadastro deste navegador sobe só quando é mais novo', async () => {
    await abrir([tag('casa', 'estrela', T2), tag('mercado', 'carrinho'), tag('antiga', null, T1, T1)]);
    const caminhos = enviados().map((item) => item.caminho).sort();
    expect(caminhos).toEqual(['usuarios/u1/tags/casa', 'usuarios/u1/tags/mercado']);
    expect((await listarTagsConta()).find((item) => item.chave === 'casa')?.icone).toBe('estrela');
  });

  it('planejarSubidaLocal: empate fica com a conta e registro sem data válida não sobe', () => {
    const conta = new Map([['casa', tag('casa', 'casa', T2)]]);
    expect(planejarSubidaLocal([tag('casa', 'estrela', T2)], conta)).toEqual([]);
    expect(planejarSubidaLocal([{ ...tag('nova', null), updatedAt: '' }], conta)).toEqual([]);
  });
});
