import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import BarraSuperiorPC from './BarraSuperiorPC';
import LinhaTituloLugar from './LinhaTituloLugar';
import MenuOpcoesMural from './MenuOpcoesMural';

type Modo = 'manual' | 'recentes' | 'data';
const OPCOES = [
  { id: 'manual', rotulo: 'Minha ordem' },
  { id: 'recentes', rotulo: 'Data de criação' },
  { id: 'data', rotulo: 'Data de vencimento' },
] as const;

describe('botão Ordenar na linha do título do lugar', () => {
  let raiz: Root;
  let area: HTMLDivElement;
  let modo: Modo;
  const aoMudarOrdem = vi.fn((novo: Modo) => { modo = novo; desenhar(); });

  function desenhar() {
    act(() => raiz.render(
      <>
        <BarraSuperiorPC busca="" aoBuscar={() => {}} totalHoje={0} aoAbrirHoje={() => {}} aoAbrirLateral={() => {}}
          somAtivo tema="claro" aoAlternarSom={() => {}} aoAlternarTema={() => {}} />
        <LinhaTituloLugar<Modo> titulo="Todos os laços" contagem="3" tagAtiva={null} aoLimparTag={() => {}}
          modoOrdem={modo} opcoesOrdem={OPCOES} aoMudarOrdem={aoMudarOrdem} />
      </>,
    ));
  }

  const gatilho = () => area.querySelector<HTMLButtonElement>('button[aria-haspopup="listbox"]')!;
  const lista = () => area.querySelector<HTMLUListElement>('[role="listbox"]');
  const opcoes = () => Array.from(area.querySelectorAll<HTMLLIElement>('[role="option"]'));
  const teclar = (alvo: Element, key: string) =>
    act(() => { alvo.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })); });

  beforeEach(async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    modo = 'manual';
    aoMudarOrdem.mockClear();
    area = document.createElement('div');
    document.body.append(area);
    raiz = createRoot(area);
    desenhar();
    // O botão Ordenar carrega depois do primeiro desenho da barra.
    await act(async () => { await import('./BotaoOrdenar'); });
  });

  afterEach(() => {
    act(() => raiz.unmount());
    area.remove();
    vi.unstubAllGlobals();
  });

  it('mostra a ordem atual no gatilho, logo depois da busca e fora do menu de três pontos', () => {
    expect(gatilho().textContent).toContain('Minha ordem');
    expect(gatilho().getAttribute('aria-label')).toBe('Ordem dos laços: Minha ordem');
    expect(gatilho().getAttribute('aria-expanded')).toBe('false');
    const busca = area.querySelector('input[aria-label="Pesquisar nos laços"]')!;
    expect(busca.compareDocumentPosition(gatilho()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const maisOpcoes = area.querySelector<HTMLButtonElement>('button[aria-controls="menu-mural-pc"]')!;
    expect(maisOpcoes.getAttribute('aria-label')).not.toContain('ordem');
  });

  it('abre a lista com as três ordens e o check só na escolhida', () => {
    act(() => gatilho().click());
    expect(lista()?.getAttribute('aria-label')).toBe('Ordem dos laços');
    expect(opcoes().map((o) => o.textContent)).toEqual(['Minha ordem', 'Data de criação', 'Data de vencimento']);
    expect(opcoes().map((o) => o.getAttribute('aria-selected'))).toEqual(['true', 'false', 'false']);
    expect(opcoes()[0].querySelector('svg')).not.toBeNull();
    expect(opcoes()[1].querySelector('svg')).toBeNull();
    expect(document.activeElement).toBe(opcoes()[0]);
  });

  it('escolhe pelo clique, fecha e devolve o foco ao gatilho com o novo nome', () => {
    act(() => gatilho().click());
    act(() => opcoes()[1].click());
    expect(aoMudarOrdem).toHaveBeenCalledWith('recentes');
    expect(lista()).toBeNull();
    expect(gatilho().textContent).toContain('Data de criação');
    expect(document.activeElement).toBe(gatilho());
  });

  it('navega pelas setas e escolhe com Enter', () => {
    gatilho().focus();
    teclar(gatilho(), 'ArrowDown');
    expect(lista()).not.toBeNull();
    teclar(lista()!, 'ArrowDown');
    teclar(lista()!, 'ArrowDown');
    expect(document.activeElement).toBe(opcoes()[2]);
    teclar(lista()!, 'Enter');
    expect(aoMudarOrdem).toHaveBeenCalledWith('data');
    expect(lista()).toBeNull();
  });

  it('fecha com Esc sem escolher e devolve o foco ao gatilho', () => {
    act(() => gatilho().click());
    teclar(lista()!, 'Escape');
    expect(lista()).toBeNull();
    expect(aoMudarOrdem).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(gatilho());
  });

  it('fecha com clique fora sem escolher', () => {
    act(() => gatilho().click());
    act(() => { document.body.dispatchEvent(new Event('pointerdown', { bubbles: true })); });
    expect(lista()).toBeNull();
    expect(aoMudarOrdem).not.toHaveBeenCalled();
  });

  it('no celular a ordem vira lista com check dentro do menu, e o menu do PC fica sem ordem', () => {
    const fechar = vi.fn((acao?: () => void) => acao?.());
    const comum = { somAtivo: true, tema: 'claro' as const, fechar, aoAlternarSom: () => {}, aoAlternarTema: () => {} };
    act(() => raiz.render(<MenuOpcoesMural<Modo> celular id="menu-cel" modoOrdem="recentes" opcoesOrdem={OPCOES} aoMudarOrdem={aoMudarOrdem} {...comum} />));
    const grupo = area.querySelector('[role="radiogroup"]')!;
    expect(area.querySelector('#' + grupo.getAttribute('aria-labelledby'))?.textContent).toBe('Ordem dos laços');
    const radios = Array.from(grupo.querySelectorAll<HTMLButtonElement>('[role="radio"]'));
    expect(radios.map((r) => r.getAttribute('aria-checked'))).toEqual(['false', 'true', 'false']);
    expect(radios[1].querySelector('svg')).not.toBeNull();
    act(() => radios[2].click());
    expect(aoMudarOrdem).toHaveBeenCalledWith('data');
    act(() => raiz.render(<MenuOpcoesMural<Modo> id="menu-pc" {...comum} />));
    expect(area.querySelector('[role="radiogroup"]')).toBeNull();
  });
});
