import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Laco } from '../contracts/laco';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/**
 * Bug do laço duplicado no celular: o laço era gravado, mas a recarga do mural que vem
 * depois estourava (no Chrome do Android, `new Notification` lança "Illegal constructor").
 * O erro subia para o compositor, que ficava aberto, e cada toque novo gravava outra cópia.
 */
const falhas = vi.hoisted(() => ({ resumo: false, listar: false }));

vi.mock('../services/lacosService', async (original) => {
  const real = await original<typeof import('../services/lacosService')>();
  return {
    ...real,
    listarLacos: async () => {
      if (falhas.listar) throw new Error('rede caiu');
      return real.listarLacos();
    },
    dispararResumoDiarioSeNecessario: async () => {
      if (falhas.resumo) {
        throw new TypeError("Failed to construct 'Notification': Illegal constructor.");
      }
      return false;
    },
    verificarNotificacoesPendentes: async () => false,
  };
});

// Sem canal entre abas: o aviso da própria gravação relia o mural com a leitura quebrada de
// propósito e a rejeição escapava do teste.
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

describe('useLacos · criar no celular', () => {
  beforeEach(() => {
    fallbackResetarParaTeste(true);
    falhas.resumo = false;
    falhas.listar = false;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('devolve o laço gravado mesmo quando a notificação da recarga estoura', async () => {
    const { api, desmontar } = await montarApi();
    falhas.resumo = true;

    let criado: Laco | undefined;
    await act(async () => {
      criado = await api().criar({ texto: 'comprar pilhas' }, false);
    });

    expect(criado?.texto).toBe('comprar pilhas');
    expect(fallbackListarLacos().filter((l) => l.texto === 'comprar pilhas')).toHaveLength(1);
    expect(lerEstadoCacheLacos().lacos.map((l) => l.id)).toContain(criado!.id);
    desmontar();
  });

  it('devolve o laço gravado e já o mostra quando a leitura do mural falha depois de gravar', async () => {
    const { api, desmontar } = await montarApi();
    vi.useFakeTimers();
    falhas.listar = true;

    let criado: Laco | undefined;
    await act(async () => {
      const promessa = api().criar({ texto: 'levar o carro' }, false);
      await vi.advanceTimersByTimeAsync(10_000);
      criado = await promessa;
    });

    expect(criado?.texto).toBe('levar o carro');
    expect(lerEstadoCacheLacos().lacos.map((l) => l.id)).toContain(criado!.id);
    desmontar();
  });
});
