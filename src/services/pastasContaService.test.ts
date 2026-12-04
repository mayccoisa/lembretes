import { beforeEach, describe, expect, it, vi } from 'vitest';

const fb = vi.hoisted(() => ({
  setDoc: vi.fn(),
  commit: vi.fn(),
  loteSets: [] as Array<{ caminho: string; dados: unknown }>,
  snapshots: new Map<string, (s: unknown) => void>(),
}));

vi.mock('firebase/firestore', () => ({
  collection: (_banco: unknown, ...partes: string[]) => partes.join('/'),
  doc: (colecao: string, id: string) => `${colecao}/${id}`,
  setDoc: fb.setDoc,
  writeBatch: () => ({
    set: (caminho: string, dados: unknown) => fb.loteSets.push({ caminho, dados }),
    commit: fb.commit,
  }),
  onSnapshot: (colecao: string, aoMudar: (s: unknown) => void) => {
    fb.snapshots.set(colecao.split('/').at(-1)!, aoMudar);
    return () => {};
  },
}));
vi.mock('./sincronizacaoService', () => ({ recursos: () => ({ banco: {}, storage: {} }) }));

import {
  apagarPastaConta, chavePendentesPastas, criarPastaConta, encerrarPastasConta, estadoPastasConta,
  gravarVinculoSeMudou, iniciarPastasConta, listarPastasConta, pastaIdDoLaco, vinculoMaisNovo,
} from './pastasContaService';

const T1 = '2026-12-01T10:00:00.000Z';
const T2 = '2026-12-02T10:00:00.000Z';

function emitir(colecao: string, docs: Array<{ id: string; dados: unknown; tipo?: string }>) {
  fb.snapshots.get(colecao)?.({
    docChanges: () => docs.map(({ id, dados, tipo }) => ({ type: tipo ?? 'added', doc: { id, data: () => dados } })),
  });
}

const esperar = () => new Promise((ok) => setTimeout(ok, 10));
const ganchos = () => ({ aoMudar: vi.fn(), aoMudarVinculos: vi.fn() });

async function abrir(uid = 'u1', g = ganchos()) {
  const pronto = iniciarPastasConta(uid, g);
  emitir('pastas', [{ id: 'p1', dados: { nome: 'Casa', ordem: null, createdAt: T1, updatedAt: T1, deletedAt: null } }]);
  emitir('lembretes_pasta', [
    { id: 'l1', dados: { pastaId: 'p1', updatedAt: T1, deletedAt: null } },
    { id: 'l2', dados: { pastaId: 'p1', updatedAt: T1, deletedAt: null } },
    { id: 'l3', dados: { pastaId: null, updatedAt: T1, deletedAt: null } },
  ]);
  await pronto;
  return g;
}

describe('pastas na conta', () => {
  beforeEach(() => {
    encerrarPastasConta();
    localStorage.clear();
    fb.setDoc.mockReset().mockResolvedValue(undefined);
    fb.commit.mockReset().mockResolvedValue(undefined);
    fb.loteSets = [];
    fb.snapshots.clear();
  });

  it('lê pastas e vínculos da conta e junta a pasta ao laço', async () => {
    await abrir();
    expect((await listarPastasConta()).map((pasta) => pasta.nome)).toEqual(['Casa']);
    expect(pastaIdDoLaco('l1')).toBe('p1');
    expect(pastaIdDoLaco('l3')).toBeNull();
    expect(pastaIdDoLaco('sem-vinculo')).toBeNull();
  });

  it('descarta documento de pasta fora da forma', async () => {
    const pronto = iniciarPastasConta('u1', ganchos());
    emitir('pastas', [{ id: 'ruim', dados: { nome: 'x'.repeat(41), ordem: null, createdAt: T1, updatedAt: T1, deletedAt: null } }]);
    emitir('lembretes_pasta', []);
    await pronto;
    expect(await listarPastasConta()).toEqual([]);
  });

  it('apagar marca deletedAt e zera os vínculos da pasta no mesmo lote', async () => {
    await abrir();
    await apagarPastaConta('p1');
    expect(fb.commit).toHaveBeenCalledTimes(1);
    const caminhos = fb.loteSets.map((item) => item.caminho);
    expect(caminhos).toEqual(['usuarios/u1/pastas/p1', 'usuarios/u1/lembretes_pasta/l1', 'usuarios/u1/lembretes_pasta/l2']);
    expect(fb.loteSets[0].dados).toMatchObject({ nome: 'Casa', deletedAt: expect.any(String) });
    expect(fb.loteSets[1].dados).toMatchObject({ pastaId: null, deletedAt: null });
    expect(await listarPastasConta()).toEqual([]);
  });

  it('pasta que não subiu fica na fila do navegador, visível, e volta na próxima sessão', async () => {
    fb.setDoc.mockRejectedValue(new Error('sem rede'));
    await abrir();
    const nova = criarPastaConta('Mercado');
    await esperar();
    expect(estadoPastasConta()).toEqual({ pendentes: 1, falhou: true });
    expect(JSON.parse(localStorage.getItem(chavePendentesPastas('u1'))!)[0].id).toBe(nova.id);

    // Snapshot da conta sem a pasta não apaga a alteração local.
    emitir('pastas', [{ id: nova.id, dados: { nome: 'Outro', ordem: null, createdAt: T1, updatedAt: T1, deletedAt: null } }]);
    expect((await listarPastasConta()).map((pasta) => pasta.nome)).toContain('Mercado');

    encerrarPastasConta();
    fb.setDoc.mockReset().mockResolvedValue(undefined);
    await abrir();
    await esperar();
    expect(fb.setDoc).toHaveBeenCalledWith(`usuarios/u1/pastas/${nova.id}`, expect.objectContaining({ nome: 'Mercado' }));
    expect(estadoPastasConta()).toEqual({ pendentes: 0, falhou: false });
    expect(localStorage.getItem(chavePendentesPastas('u1'))).toBeNull();
  });

  it('grava o vínculo só quando a pasta do laço muda', async () => {
    await abrir();
    await gravarVinculoSeMudou('l1', 'p1', T2);
    expect(fb.setDoc).not.toHaveBeenCalled();
    await gravarVinculoSeMudou('l1', '', T2);
    expect(fb.setDoc).toHaveBeenCalledWith('usuarios/u1/lembretes_pasta/l1', { pastaId: null, updatedAt: T2, deletedAt: null });
    expect(pastaIdDoLaco('l1')).toBeNull();
  });

  it('avisa a fonte dos laços quando um vínculo muda na conta', async () => {
    const g = await abrir();
    emitir('lembretes_pasta', [{ id: 'l3', dados: { pastaId: 'p1', updatedAt: T2, deletedAt: null }, tipo: 'modified' }]);
    expect(g.aoMudarVinculos).toHaveBeenLastCalledWith(['l3']);
    expect(pastaIdDoLaco('l3')).toBe('p1');
  });

  it('conflito por updatedAt: o mais novo vence, empate fica com o aplicado', () => {
    expect(vinculoMaisNovo({ updatedAt: T2 }, { updatedAt: T1 })).toBe(true);
    expect(vinculoMaisNovo({ updatedAt: T1 }, { updatedAt: T2 })).toBe(false);
    expect(vinculoMaisNovo({ updatedAt: T1 }, { updatedAt: T1 })).toBe(false);
    expect(vinculoMaisNovo({ updatedAt: T1 }, null)).toBe(true);
  });
});
