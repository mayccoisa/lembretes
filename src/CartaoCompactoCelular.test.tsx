import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Laco } from './contracts/laco';
import { fallbackCriarLaco, fallbackResetarParaTeste } from './services/localStoreFallback';
import { CartaoLaco } from './components/mural/CartaoLaco';
import { ModalEditarLaco } from './components/mural/ModalEditarLaco';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const nada = async () => {};
let raiz: Root;
let caixa: HTMLDivElement;
const matchMediaOriginal = window.matchMedia;

function simularTela(estreita: boolean) {
  window.matchMedia = ((consulta: string) => ({
    matches: estreita,
    media: consulta,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
}

function criarLaco(extra: Record<string, unknown> = {}): Laco {
  fallbackResetarParaTeste();
  return fallbackCriarLaco({ titulo: 'Compras', texto: '', modo: 'texto', itens: [], ...extra } as never);
}

function montarCartao(laco: Laco, aoEditar = vi.fn()) {
  act(() => {
    raiz.render(
      <CartaoLaco laco={laco} aoDesfazer={nada} aoReamarrar={nada} aoExcluir={nada} aoAlternarFixado={nada}
        aoAlternarItemChecklist={nada} aoEditar={aoEditar} aoAmpliarImagem={() => {}} aoMoverParaMural={nada} />,
    );
  });
  return aoEditar;
}

beforeEach(() => {
  caixa = document.createElement('div');
  document.body.appendChild(caixa);
  raiz = createRoot(caixa);
});

afterEach(() => {
  act(() => raiz.unmount());
  caixa.remove();
  window.matchMedia = matchMediaOriginal;
});

describe('cartão compacto do celular (LI-7 e LI-8)', () => {
  it('no celular o cartão ativo não mostra editar, fixar nem excluir', () => {
    simularTela(true);
    montarCartao(criarLaco());
    expect(caixa.querySelector('[aria-label="Editar laço"]')).toBeNull();
    expect(caixa.querySelector('[aria-label="Fixar no topo"]')).toBeNull();
    expect(caixa.querySelector('[aria-label="Excluir laço"]')).toBeNull();
    expect(caixa.querySelector('span.w-8')).toBeNull();
  });

  it('no PC o cartão ativo continua com editar e fixar', async () => {
    simularTela(false);
    montarCartao(criarLaco());
    await act(async () => {
      await import('./components/mural/AcoesCartaoAtivo');
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(caixa.querySelector('[aria-label="Editar laço"]')).not.toBeNull();
    expect(caixa.querySelector('[aria-label="Fixar no topo"]')).not.toBeNull();
  });

  it('no celular o título é um botão que abre o laço', () => {
    simularTela(true);
    const laco = criarLaco();
    const aoEditar = montarCartao(laco);
    const botao = caixa.querySelector<HTMLButtonElement>('button[aria-label="Abrir laço Compras"]');
    expect(botao).not.toBeNull();
    act(() => botao!.click());
    expect(aoEditar).toHaveBeenCalledTimes(1);
    expect(aoEditar.mock.calls[0][0].id).toBe(laco.id);
  });

  it('no celular o checklist mostra 3 itens e o resto como +n', () => {
    simularTela(true);
    const itens = ['a', 'b', 'c', 'd', 'e'].map((texto) => ({ texto, concluido: false }));
    montarCartao(criarLaco({ modo: 'checklist', itens }));
    expect(caixa.querySelectorAll('input[type="checkbox"]')).toHaveLength(3);
    expect(caixa.textContent).toContain('+2');
  });

  it('na Entrada do celular só fica a ação principal', async () => {
    simularTela(true);
    montarCartao({ ...criarLaco(), estado: 'entrada' });
    await act(async () => {
      await import('./components/mural/AcoesCartaoSecundarias');
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(caixa.textContent).toContain('Mover para o mural');
    expect(caixa.querySelector('[aria-label="Excluir definitivamente"]')).toBeNull();
  });
});

describe('modal do laço oferece fixar, pasta e excluir', () => {
  it('mostra Fixar, Pasta e Excluir quando há pastas e exclusão', () => {
    const laco = criarLaco();
    const html = renderToStaticMarkup(
      <ModalEditarLaco laco={laco} aoSalvar={nada} aoImportarImagem={async () => ({ url: '', nome: '' })}
        aoFechar={() => {}} aoExcluir={nada} pastas={[{ id: 'p1', nome: 'Casa' }]} />,
    );
    expect(html).toContain('aria-label="Fixar no topo"');
    expect(html).toContain('Pasta');
    expect(html).toContain('Excluir');
  });
});
