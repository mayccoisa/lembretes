import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CampoTags } from './CampoTags';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let raiz: Root;
let caixa: HTMLDivElement;
let ultimo: string[] = [];

beforeEach(() => {
  caixa = document.createElement('div');
  document.body.appendChild(caixa);
  raiz = createRoot(caixa);
  ultimo = ['intocado'];
});

afterEach(() => {
  act(() => raiz.unmount());
  caixa.remove();
});

function Controlado({ inicial }: { inicial: string[] }) {
  const [tags, setTags] = useState(inicial);
  return (
    <CampoTags
      tags={tags}
      existentes={['mercado', 'casa', 'trabalho']}
      aoMudar={(novas) => {
        ultimo = novas;
        setTags(novas);
      }}
    />
  );
}

function montar(inicial: string[] = []) {
  act(() => raiz.render(<Controlado inicial={inicial} />));
  return caixa.querySelector('input') as HTMLInputElement;
}

function digitar(input: HTMLInputElement, valor: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  act(() => {
    input.focus();
    setter?.call(input, valor);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

function tecla(input: HTMLInputElement, key: string) {
  act(() => {
    input.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  });
}

describe('CampoTags', () => {
  it('Enter e vírgula adicionam a tag normalizada', () => {
    const input = montar();
    digitar(input, 'Casa Nova');
    tecla(input, 'Enter');
    expect(ultimo).toEqual(['casanova']);
    digitar(input, 'feira');
    tecla(input, ',');
    expect(ultimo).toEqual(['casanova', 'feira']);
  });

  it('Backspace no campo vazio tira a última', () => {
    const input = montar(['a', 'b']);
    tecla(input, 'Backspace');
    expect(ultimo).toEqual(['a']);
  });

  it('não repete tag (sem acento) e sugere as existentes', () => {
    const input = montar(['mercado']);
    digitar(input, 'Mércado');
    tecla(input, 'Enter');
    expect(ultimo).toEqual(['intocado']);
    digitar(input, 'ca');
    const opcoes = [...caixa.querySelectorAll('[role="option"]')].map((o) => o.textContent);
    expect(opcoes).toEqual(['#casa']);
    tecla(input, 'ArrowDown');
    tecla(input, 'Enter');
    expect(ultimo).toEqual(['mercado', 'casa']);
  });

  it('botão de tirar tem nome acessível', () => {
    montar(['casa']);
    const botao = caixa.querySelector('button[aria-label="Tirar a tag casa"]') as HTMLButtonElement;
    act(() => botao.click());
    expect(ultimo).toEqual([]);
  });
});
