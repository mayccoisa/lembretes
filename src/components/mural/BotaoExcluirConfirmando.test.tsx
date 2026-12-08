import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BotaoExcluirConfirmando } from './BotaoExcluirConfirmando';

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
  vi.useRealTimers();
});

const botao = () => caixa.querySelector('button')!;

describe('BotaoExcluirConfirmando', () => {
  it('o primeiro toque só arma e o segundo exclui', () => {
    const excluir = vi.fn();
    act(() => raiz.render(<BotaoExcluirConfirmando comRotulo aoExcluir={excluir} />));
    act(() => botao().click());
    expect(excluir).not.toHaveBeenCalled();
    expect(botao().getAttribute('aria-label')).toBe('Confirmar exclusão do laço');
    expect(botao().textContent).toContain('Excluir?');
    act(() => botao().click());
    expect(excluir).toHaveBeenCalledTimes(1);
  });

  it('desarma sozinho depois de alguns segundos', () => {
    vi.useFakeTimers();
    const excluir = vi.fn();
    act(() => raiz.render(<BotaoExcluirConfirmando aoExcluir={excluir} />));
    act(() => botao().click());
    act(() => vi.advanceTimersByTime(5000));
    expect(botao().getAttribute('aria-label')).toBe('Excluir laço');
    act(() => botao().click());
    expect(excluir).not.toHaveBeenCalled();
  });
});
