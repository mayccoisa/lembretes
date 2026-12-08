import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { UseTranscricao } from '../../hooks/useTranscricao';
import { CompositorLaco } from './CompositorLaco';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let raiz: Root;
let caixa: HTMLDivElement;
let fora: HTMLButtonElement;

beforeEach(() => {
  caixa = document.createElement('div');
  fora = document.createElement('button');
  document.body.append(caixa, fora);
  raiz = createRoot(caixa);
});

afterEach(() => {
  vi.useRealTimers();
  act(() => raiz.unmount());
  caixa.remove();
  fora.remove();
});

function transcricao(parcial: Partial<UseTranscricao> = {}): UseTranscricao {
  return {
    disponivel: true, cota: null, etapa: { etapa: 'parado' }, nivel: 0, gravar: vi.fn(), parar: vi.fn(), cancelar: vi.fn(),
    enviarArquivo: vi.fn(), tentarDeNovo: vi.fn(), dispensar: vi.fn(), podeAmarrarAntes: false, entregarAoLaco: vi.fn(),
    registrarReceptor: vi.fn(), assumirReceptor: vi.fn(() => () => undefined), ...parcial,
  };
}

/**
 * Relato do dono: gravou, a transcrição chegou, clicou fora e perdeu o lembrete.
 * Regra 6: clicar fora do compositor com conteúdo amarra o laço.
 */
describe('CompositorLaco · clique fora com a voz', () => {
  function montar() {
    const t = transcricao();
    const criar = vi.fn(async () => 'laco-1');
    act(() =>
      raiz.render(
        <CompositorLaco gatilhoFocoNovo={1} aoCriar={criar} aoImportarImagem={vi.fn()}
          aoSalvarRascunho={vi.fn()} aoLimparRascunho={vi.fn()} transcricao={t} />,
      ),
    );
    act(() => caixa.querySelector('textarea')!.focus());
    const receptor = vi.mocked(t.registrarReceptor).mock.calls.map((c) => c[0]).find(Boolean)!;
    return { criar, receptor };
  }

  it('texto que chega logo depois do clique fora vira laço em vez de sumir', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { criar, receptor } = montar();
    // Clique fora; o texto transcrito cai antes de o clique fora decidir (120 ms).
    act(() => fora.focus());
    await act(async () => {
      await receptor('comprar pão');
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });
    vi.useRealTimers();
    await vi.waitFor(() => expect(criar).toHaveBeenCalledWith(expect.objectContaining({ texto: 'comprar pão' })));
    expect(document.activeElement).toBe(fora);
  });

  it('texto que chega com o compositor já fechado pelo clique fora também vira laço', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { criar, receptor } = montar();
    act(() => fora.focus());
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });
    vi.useRealTimers();
    // Celular lento: a interpretação da fala carrega depois de o compositor fechar vazio.
    await act(async () => {
      await receptor('ligar para o técnico');
    });
    await vi.waitFor(() => expect(criar).toHaveBeenCalledWith(expect.objectContaining({ texto: 'ligar para o técnico' })));
  });

  it('o compositor entrega a transcrição só depois de o texto estar no campo', async () => {
    const t = transcricao();
    act(() =>
      raiz.render(
        <CompositorLaco gatilhoFocoNovo={1} aoCriar={vi.fn()} aoImportarImagem={vi.fn()}
          aoSalvarRascunho={vi.fn()} aoLimparRascunho={vi.fn()} transcricao={t} />,
      ),
    );
    const receptor = vi.mocked(t.registrarReceptor).mock.calls.map((c) => c[0]).find(Boolean)!;
    // A fila apaga a entrada quando o receptor termina: ele precisa esperar o texto entrar.
    let resultado: unknown;
    await act(async () => {
      resultado = receptor('ligar para o técnico');
      await resultado;
    });
    expect(resultado).toBeInstanceOf(Promise);
    expect(caixa.querySelector('textarea')?.value).toBe('ligar para o técnico');
  });
});
