import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import BarraSelecao from './BarraSelecao';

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

const botaoExcluir = () => [...caixa.querySelectorAll('button')].find((b) => /excluir/i.test(b.textContent ?? ''))!;

function montar(excluir = vi.fn(), sair = vi.fn()) {
  act(() =>
    raiz.render(
      <BarraSelecao visao="ativo" selecao={new Set(['a', 'b', 'c', 'sumiu'])} celular={false} pastas={[{ id: 'p1', nome: 'Casa' }]} aoSair={sair}
        lacos={{ ativosFixados: [{ id: 'a' }], ativosOutros: [{ id: 'b' }, { id: 'x' }, { id: 'c' }], excluirVarios: excluir, moverVariosParaPasta: vi.fn() }} />,
    ),
  );
  return { excluir, sair };
}

describe('BarraSelecao', () => {
  it('anuncia a contagem numa barra de ferramentas', () => {
    montar();
    expect(caixa.querySelector('[role="toolbar"]')).not.toBeNull();
    expect(caixa.querySelector('[aria-live="polite"]')?.textContent).toBe('3 selecionados');
  });

  it('excluir pede dois toques e exclui todos os ids', () => {
    const { excluir, sair } = montar();
    expect(botaoExcluir().textContent).toBe('Excluir 3');
    act(() => botaoExcluir().click());
    expect(excluir).not.toHaveBeenCalled();
    expect(botaoExcluir().textContent).toBe('Confirmar: excluir 3?');
    act(() => botaoExcluir().click());
    expect(excluir).toHaveBeenCalledTimes(1);
    expect(excluir).toHaveBeenCalledWith(['a', 'b', 'c']);
    expect(sair).toHaveBeenCalledTimes(1);
  });

  it('a confirmação desarma sozinha depois de 4 segundos', () => {
    vi.useFakeTimers();
    const { excluir } = montar();
    act(() => botaoExcluir().click());
    act(() => vi.advanceTimersByTime(4100));
    expect(botaoExcluir().textContent).toBe('Excluir 3');
    act(() => botaoExcluir().click());
    expect(excluir).not.toHaveBeenCalled();
  });

  it('trocar de aba, pasta ou filtro sai da seleção', () => {
    const sair = vi.fn();
    const barra = (visao: string) => (
      <BarraSelecao visao={visao} selecao={new Set(['a'])} celular pastas={[]} aoSair={sair}
        lacos={{ ativosFixados: [], ativosOutros: [{ id: 'a' }], excluirVarios: vi.fn(), moverVariosParaPasta: vi.fn() }} />
    );
    act(() => raiz.render(barra('ativo|todas')));
    expect(sair).not.toHaveBeenCalled();
    act(() => raiz.render(barra('ativo|pasta-casa')));
    expect(sair).toHaveBeenCalledTimes(1);
  });

  it('Esc e o X saem da seleção', () => {
    const { sair } = montar();
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(sair).toHaveBeenCalledTimes(1);
    act(() => caixa.querySelector<HTMLButtonElement>('[aria-label="Sair da seleção"]')!.click());
    expect(sair).toHaveBeenCalledTimes(2);
  });
});
