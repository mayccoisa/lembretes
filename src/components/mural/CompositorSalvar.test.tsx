import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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

const botaoAmarrar = () =>
  [...caixa.querySelectorAll('button')].find((b) => /amarrar laço$/i.test(b.textContent ?? ''))!;

describe('CompositorLaco · salvar uma vez só', () => {
  it('toques repetidos enquanto o laço está sendo gravado criam um laço só', async () => {
    let concluir: () => void = () => {};
    const criar = vi.fn(() => new Promise<void>((ok) => (concluir = ok)));
    act(() =>
      raiz.render(
        <CompositorLaco gatilhoFocoNovo={1} aoCriar={criar} aoImportarImagem={vi.fn()}
          aoSalvarRascunho={vi.fn()} aoLimparRascunho={vi.fn()} />,
      ),
    );
    digitar(caixa.querySelector('textarea')!, 'comprar pilhas');
    const amarrar = botaoAmarrar();
    // Toques que chegam antes de a tela redesenhar o botão desabilitado (celular lento).
    await act(async () => {
      amarrar.click();
      amarrar.click();
      amarrar.click();
    });
    expect(criar).toHaveBeenCalledTimes(1);
    await act(async () => concluir());
    expect(caixa.querySelector('textarea')).toBeNull();
  });
});
