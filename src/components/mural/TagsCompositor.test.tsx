import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { UseTranscricao } from '../../hooks/useTranscricao';
import { CompositorLaco } from './CompositorLaco';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let raiz: Root;
let caixa: HTMLDivElement;

beforeEach(() => {
  caixa = document.createElement('div');
  document.body.appendChild(caixa);
  raiz = createRoot(caixa);
});

afterEach(() => {
  act(() => raiz.unmount());
  caixa.remove();
});

function digitar(campo: HTMLTextAreaElement, valor: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
  act(() => {
    setter.call(campo, valor);
    campo.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

function transcricao(): UseTranscricao {
  return {
    disponivel: true, cota: null, etapa: { etapa: 'parado' }, nivel: 0, gravar: vi.fn(), parar: vi.fn(), cancelar: vi.fn(),
    enviarArquivo: vi.fn(), tentarDeNovo: vi.fn(), dispensar: vi.fn(), podeAmarrarAntes: false, entregarAoLaco: vi.fn(), registrarReceptor: vi.fn(),
    assumirReceptor: vi.fn(() => () => undefined),
  };
}

describe('tags no CompositorLaco', () => {
  it('mostra a prévia da hashtag e amarra com a tag fora do texto', async () => {
    const criar = vi.fn(async () => undefined);
    act(() =>
      raiz.render(
        <CompositorLaco gatilhoFocoNovo={1} aoCriar={criar} aoImportarImagem={vi.fn()}
          aoSalvarRascunho={vi.fn()} aoLimparRascunho={vi.fn()} tagsExistentes={['casa']} />,
      ),
    );
    digitar(caixa.querySelector('textarea')!, 'comprar pão #mercado');
    await vi.waitFor(() => expect(caixa.textContent).toContain('#mercado'));
    const amarrar = [...caixa.querySelectorAll('button')].find((b) => /amarrar/i.test(b.textContent ?? ''));
    expect(amarrar).toBeTruthy();
    await act(async () => amarrar!.click());
    expect(criar).toHaveBeenCalledWith(expect.objectContaining({ texto: 'comprar pão', tags: ['mercado'] }));
  });

  it('a fala entendida vira rascunho com tags e o chip desfaz', async () => {
    const t = transcricao();
    const salvar = vi.fn();
    act(() =>
      raiz.render(
        <CompositorLaco gatilhoFocoNovo={1} aoCriar={vi.fn()} aoImportarImagem={vi.fn()}
          aoSalvarRascunho={salvar} aoLimparRascunho={vi.fn()} transcricao={t} />,
      ),
    );
    const receptor = vi.mocked(t.registrarReceptor).mock.calls.map((c) => c[0]).find(Boolean);
    act(() => {
      void receptor?.('comprar pão tag mercado');
    });
    await vi.waitFor(() => expect(salvar).toHaveBeenLastCalledWith(expect.objectContaining({ tags: ['mercado'] })));
    const desfazer = await vi.waitFor(() => {
      const b = caixa.querySelector('[aria-label="Desfazer #mercado"]') as HTMLButtonElement | null;
      expect(b).not.toBeNull();
      return b!;
    });
    expect(caixa.textContent).toContain('Entendi:');
    await act(async () => desfazer.click());
    await vi.waitFor(() => expect(salvar).toHaveBeenLastCalledWith(expect.objectContaining({ tags: [] })));
    expect(caixa.querySelector('textarea')?.value).toContain('tag mercado');
  });
});
