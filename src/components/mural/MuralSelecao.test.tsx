import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Laco } from '../../contracts/laco';
import { MuralOrdenavel } from './MuralOrdenavel';

// Peças carregadas com lazy() no mural: já em memória, a folha abre sem esperar a transformação.
await import('./MenuMoverPasta');
await import('./SelecaoCartao');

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

function laco(id: string, titulo: string): Laco {
  return { id, titulo, texto: '', modo: 'texto', itens: [], tags: [], corFita: 'amarelo', estado: 'ativo', fixado: false, pastaId: null } as unknown as Laco;
}

const editar = vi.fn();
const moverParaPasta = vi.fn(async () => {});

/** Mesmo arranjo do App: o estado da seleção fica fora do mural. */
function Mural() {
  const [selecao, setSelecao] = useState<ReadonlySet<string> | null>(null);
  return (
    <MuralOrdenavel
      fixados={[]}
      outros={[laco('l1', 'Pão'), laco('l2', 'Leite')]}
      ordenavel={false}
      aoMover={vi.fn()}
      aoMoverUmaPosicao={vi.fn()}
      pastas={[{ id: 'p1', nome: 'Casa' }]}
      aoMoverParaPasta={moverParaPasta}
      selecao={{ ids: selecao, aoMudar: setSelecao, circuloNoHover: false }}
      renderizarCartao={(l) => (
        <article onClick={() => editar(l.id)}>
          <h3>{l.titulo}</h3>
        </article>
      )}
    />
  );
}

const cartao = (id: string) => caixa.querySelector<HTMLElement>(`[data-laco-id="${id}"]`)!;
const capa = (id: string) => cartao(id).querySelector<HTMLButtonElement>('button[aria-pressed]');
const marcado = (id: string) => capa(id)?.getAttribute('aria-pressed') === 'true';

function segurar(el: HTMLElement) {
  const ev = new MouseEvent('pointerdown', { bubbles: true, clientX: 10, clientY: 10 });
  Object.defineProperty(ev, 'pointerType', { value: 'touch' });
  el.dispatchEvent(ev);
}

describe('MuralOrdenavel · modo seleção no celular', () => {
  it('"Selecionar vários" na folha liga o modo com o cartão marcado sem mudar a pasta', async () => {
    vi.useFakeTimers();
    act(() => raiz.render(<Mural />));
    act(() => segurar(cartao('l1').querySelector('h3')!));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    vi.useRealTimers();
    await vi.waitFor(() => {
      expect([...document.querySelectorAll('button')].some((b) => b.textContent === 'Selecionar vários')).toBe(true);
    }, { timeout: 5000 });
    const linha = [...document.querySelectorAll('button')].find((b) => b.textContent === 'Selecionar vários')!;
    // O navegador dispara um clique ao soltar o toque longo; o mural o engole.
    act(() => document.body.click());
    await act(async () => linha.click());

    expect(document.querySelector('[role="dialog"]')).toBeNull();
    await vi.waitFor(() => expect(capa('l1')).not.toBeNull());
    expect(marcado('l1')).toBe(true);
    expect(marcado('l2')).toBe(false);
    expect(capa('l1')!.getAttribute('aria-label')).toBe('Selecionar laço Pão');
    expect(moverParaPasta).not.toHaveBeenCalled();

    // Com o modo ligado, a capa cobre o cartão: tocar marca ou desmarca e não abre a edição.
    act(() => capa('l2')!.click());
    expect(marcado('l2')).toBe(true);
    act(() => capa('l1')!.click());
    expect(marcado('l1')).toBe(false);
    expect(editar).not.toHaveBeenCalled();
  }, 15_000);
});
