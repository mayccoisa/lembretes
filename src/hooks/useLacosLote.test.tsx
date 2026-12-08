import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** Conta as leituras do mural para provar que o lote recarrega o cache uma vez só. */
const leituras = vi.hoisted(() => ({ total: 0 }));

vi.mock('../services/lacosService', async (original) => {
  const real = await original<typeof import('../services/lacosService')>();
  return {
    ...real,
    listarLacos: async () => {
      leituras.total += 1;
      return real.listarLacos();
    },
    dispararResumoDiarioSeNecessario: async () => false,
    verificarNotificacoesPendentes: async () => false,
    // O aviso entre abas também relê o mural; aqui só interessa a recarga do próprio lote.
    assinarSincronizacaoExterna: () => () => {},
  };
});

// Os testes rodam em workers do mesmo processo: sem isto, as gravações daqui avisariam o
// BroadcastChannel dos outros arquivos de teste e disparariam releituras lá.
vi.stubGlobal('BroadcastChannel', undefined);

const { useLacos, lerEstadoCacheLacos } = await import('./useLacos');
const { fallbackResetarParaTeste, fallbackListarLacos } = await import('../services/localStoreFallback');

type Api = ReturnType<typeof useLacos>;

async function montarApi(): Promise<{ api: () => Api; desmontar: () => void }> {
  const caixa = document.createElement('div');
  const raiz = createRoot(caixa);
  let atual: Api | null = null;
  function Sonda() {
    atual = useLacos();
    return null;
  }
  await act(async () => raiz.render(<Sonda />));
  return { api: () => atual!, desmontar: () => act(() => raiz.unmount()) };
}

async function criarTres(api: () => Api): Promise<string[]> {
  const ids: string[] = [];
  for (const texto of ['pão', 'leite', 'café']) {
    await act(async () => {
      ids.push((await api().criar({ texto }, false)).id);
    });
  }
  return ids;
}

describe('useLacos · ações em lote do modo seleção', () => {
  beforeEach(() => {
    fallbackResetarParaTeste(true);
  });

  it('excluirVarios exclui todos e recarrega o mural uma vez', async () => {
    const { api, desmontar } = await montarApi();
    const ids = await criarTres(api);
    const antes = leituras.total;

    await act(async () => api().excluirVarios(ids.slice(0, 2)));

    expect(leituras.total - antes).toBe(1);
    const vivos = lerEstadoCacheLacos().lacos.map((l) => l.id);
    expect(vivos).not.toContain(ids[0]);
    expect(vivos).not.toContain(ids[1]);
    expect(vivos).toContain(ids[2]);
    desmontar();
  });

  it('moverVariosParaPasta grava a pasta em todos e recarrega o mural uma vez', async () => {
    const { api, desmontar } = await montarApi();
    const ids = await criarTres(api);
    const antes = leituras.total;

    await act(async () => api().moverVariosParaPasta(ids, 'pasta-casa'));

    expect(leituras.total - antes).toBe(1);
    const gravados = fallbackListarLacos().filter((l) => ids.includes(l.id));
    expect(gravados.map((l) => l.pastaId)).toEqual(['pasta-casa', 'pasta-casa', 'pasta-casa']);

    await act(async () => api().moverVariosParaPasta(ids.slice(0, 1), null));
    expect(fallbackListarLacos().find((l) => l.id === ids[0])?.pastaId ?? null).toBeNull();
    desmontar();
  });
});
