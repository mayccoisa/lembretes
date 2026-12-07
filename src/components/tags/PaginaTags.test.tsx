import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TagCadastrada } from '../../contracts/cadastroTags';
import { recarregarCadastroTags } from '../../hooks/useCadastroTags';
// Mesma chave do cadastroTagsService (componente não importa serviço: régua T-01).
const CHAVE_CADASTRO_TAGS = 'lembretes:tags:v1';
import PaginaTags, { type PaginaTagsProps } from './PaginaTags';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let raiz: Root;
let caixa: HTMLDivElement;

const lacosPadrao = [{ tags: ['casa', 'mercado'] }, { tags: ['casa'] }];

function props(extra: Partial<PaginaTagsProps> = {}): PaginaTagsProps {
  return {
    lacos: lacosPadrao,
    tagAtiva: null,
    aoEscolherTag: vi.fn(),
    aoRenomear: vi.fn(async () => 1),
    aoApagar: vi.fn(async () => 1),
    aoVoltar: vi.fn(),
    celular: false,
    ...extra,
  };
}

function cadastrada(nome: string, icone: string | null, deletedAt: string | null = null): TagCadastrada {
  return { chave: nome, nome, icone, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z', deletedAt };
}

function semear(tags: TagCadastrada[]) {
  localStorage.setItem(CHAVE_CADASTRO_TAGS, JSON.stringify(tags));
}

async function montar(p: PaginaTagsProps) {
  await act(async () => {
    await recarregarCadastroTags();
    raiz.render(<PaginaTags {...p} />);
  });
}

function gravado(): TagCadastrada[] {
  return JSON.parse(localStorage.getItem(CHAVE_CADASTRO_TAGS) ?? '[]') as TagCadastrada[];
}

const porRotulo = (rotulo: string) => caixa.querySelector<HTMLElement>(`[aria-label="${rotulo}"]`);
const botaoPorTexto = (texto: string) =>
  [...caixa.querySelectorAll('button')].find((b) => (b.textContent ?? '').trim() === texto) as HTMLButtonElement | undefined;
const linhaDe = (texto: string) => [...caixa.querySelectorAll('li')].find((li) => (li.textContent ?? '').includes(texto));

async function clicar(el: Element | null | undefined) {
  expect(el).toBeTruthy();
  await act(async () => (el as HTMLElement).click());
}

async function digitar(campo: HTMLElement | null, valor: string) {
  expect(campo).toBeTruthy();
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  await act(async () => {
    setter.call(campo, valor);
    campo!.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

async function teclar(alvo: EventTarget, key: string) {
  await act(async () => {
    alvo.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  });
}

beforeEach(async () => {
  localStorage.removeItem(CHAVE_CADASTRO_TAGS);
  await recarregarCadastroTags();
  caixa = document.createElement('div');
  document.body.appendChild(caixa);
  raiz = createRoot(caixa);
});

afterEach(() => {
  act(() => raiz.unmount());
  caixa.remove();
  localStorage.removeItem(CHAVE_CADASTRO_TAGS);
});

describe('PaginaTags · criar tag', () => {
  it('cria pela Nova tag, lista com "Nenhum laço ainda" e grava no cadastro', async () => {
    await montar(props());
    await clicar(botaoPorTexto('Nova tag'));
    const campo = porRotulo('Nome da nova tag');
    await digitar(campo, 'projeto');
    await teclar(campo!, 'Enter');
    await vi.waitFor(() => expect(linhaDe('#projeto')).toBeTruthy());
    expect(linhaDe('#projeto')!.textContent).toContain('Nenhum laço ainda');
    expect(gravado().find((t) => t.chave === 'projeto')).toMatchObject({ nome: 'projeto', icone: null, deletedAt: null });
    expect(porRotulo('Nome da nova tag')).toBeNull();
  });

  it('nome vazio mostra o erro e não cria', async () => {
    await montar(props());
    await clicar(botaoPorTexto('Nova tag'));
    await teclar(porRotulo('Nome da nova tag')!, 'Enter');
    expect(caixa.querySelector('[role="alert"]')?.textContent).toBe('Escreva o nome da tag.');
    expect(gravado()).toEqual([]);
  });

  it('nome repetido, sem acento nem caixa, mostra o erro e não cria', async () => {
    await montar(props({ lacos: [{ tags: ['café'] }] }));
    await clicar(botaoPorTexto('Nova tag'));
    const campo = porRotulo('Nome da nova tag');
    await digitar(campo, 'CAFE');
    await teclar(campo!, 'Enter');
    expect(caixa.querySelector('[role="alert"]')?.textContent).toBe('Essa tag já existe.');
    expect(gravado()).toEqual([]);
    expect(caixa.querySelectorAll('li')).toHaveLength(1);
  });
});

describe('PaginaTags · ícone', () => {
  it('escolhe um ícone, marca aria-pressed e grava o id; Sem ícone limpa', async () => {
    await montar(props());
    // casa é a mais usada e já vem selecionada
    expect(porRotulo('Editar #casa')).toBeTruthy();
    expect(botaoPorTexto('Sem ícone')!.getAttribute('aria-pressed')).toBe('true');
    const cafe = porRotulo('Café')!;
    expect(cafe.getAttribute('aria-pressed')).toBe('false');
    await clicar(cafe);
    await vi.waitFor(() => expect(porRotulo('Café')!.getAttribute('aria-pressed')).toBe('true'));
    expect(gravado().find((t) => t.chave === 'casa')?.icone).toBe('cafe');
    expect(botaoPorTexto('Sem ícone')!.getAttribute('aria-pressed')).toBe('false');
    await clicar(botaoPorTexto('Sem ícone'));
    await vi.waitFor(() => expect(porRotulo('Café')!.getAttribute('aria-pressed')).toBe('false'));
    expect(gravado().find((t) => t.chave === 'casa')?.icone).toBeNull();
    expect(botaoPorTexto('Sem ícone')!.getAttribute('aria-pressed')).toBe('true');
  });

  it('a busca de ícone filtra a grade', async () => {
    await montar(props());
    expect(porRotulo('Café')).toBeTruthy();
    expect(porRotulo('Lavar roupa')).toBeTruthy();
    await digitar(porRotulo('Buscar ícone'), 'lavar');
    expect(porRotulo('Lavar roupa')).toBeTruthy();
    expect(porRotulo('Café')).toBeNull();
    await digitar(porRotulo('Buscar ícone'), 'zzzxyz');
    expect(caixa.textContent).toContain('Nenhum ícone com esse nome.');
  });
});

describe('PaginaTags · renomear com fusão', () => {
  async function pedirFusao() {
    await clicar(linhaDe('#mercado')!.querySelector('button'));
    const campo = caixa.querySelector<HTMLInputElement>('#nome-tag');
    expect(campo?.value).toBe('mercado');
    await digitar(campo, 'casa');
    await teclar(campo!, 'Enter');
  }

  it('avisa que as duas viram uma só e só chama aoRenomear ao confirmar; fica o ícone do destino', async () => {
    semear([cadastrada('casa', 'casa'), cadastrada('mercado', 'cozinha')]);
    const p = props();
    await montar(p);
    await pedirFusao();
    expect(caixa.querySelector('[role="alert"]')?.textContent).toContain('Já existe #casa. As duas viram uma só.');
    expect(p.aoRenomear).not.toHaveBeenCalled();
    await clicar(botaoPorTexto('Juntar'));
    expect(p.aoRenomear).toHaveBeenCalledWith('mercado', 'casa');
    await vi.waitFor(() => expect(gravado().find((t) => t.chave === 'mercado')?.deletedAt).toBeTruthy());
    expect(gravado().find((t) => t.chave === 'casa')).toMatchObject({ icone: 'casa', deletedAt: null });
  });

  it('Cancelar na fusão não chama nada', async () => {
    const p = props();
    await montar(p);
    await pedirFusao();
    await clicar(botaoPorTexto('Cancelar'));
    expect(p.aoRenomear).not.toHaveBeenCalled();
    expect(caixa.querySelector('[role="alert"]')).toBeNull();
    expect(caixa.querySelector<HTMLInputElement>('#nome-tag')?.value).toBe('mercado');
  });

  it('sem ícone no destino, herda o da origem', async () => {
    semear([cadastrada('casa', null), cadastrada('mercado', 'cozinha')]);
    const p = props();
    await montar(p);
    await pedirFusao();
    await clicar(botaoPorTexto('Juntar'));
    expect(p.aoRenomear).toHaveBeenCalledWith('mercado', 'casa');
    await vi.waitFor(() => expect(gravado().find((t) => t.chave === 'casa')?.icone).toBe('cozinha'));
  });
});

describe('PaginaTags · apagar', () => {
  it('pede confirmação com a contagem; Cancelar não chama nada', async () => {
    semear([cadastrada('mercado', null)]);
    const p = props();
    await montar(p);
    await clicar(porRotulo('Apagar #mercado'));
    expect(linhaDe('Tirar #mercado')?.textContent).toContain('Tirar #mercado de 1 laço? Os laços continuam no mural.');
    await clicar(botaoPorTexto('Cancelar'));
    expect(p.aoApagar).not.toHaveBeenCalled();
    expect(gravado().find((t) => t.chave === 'mercado')?.deletedAt).toBeNull();
    expect(porRotulo('Apagar #mercado')).toBeTruthy();
  });

  it('confirmar chama aoApagar e tira a tag do cadastro', async () => {
    semear([cadastrada('mercado', null)]);
    const p = props();
    await montar(p);
    await clicar(porRotulo('Apagar #casa'));
    expect(linhaDe('Tirar #casa')?.textContent).toContain('2 laços');
    await clicar(botaoPorTexto('Cancelar'));
    await clicar(porRotulo('Apagar #mercado'));
    await clicar(botaoPorTexto('Apagar'));
    expect(p.aoApagar).toHaveBeenCalledWith('mercado');
    await vi.waitFor(() => expect(gravado().find((t) => t.chave === 'mercado')?.deletedAt).toBeTruthy());
  });
});

describe('PaginaTags · voltar', () => {
  it('o botão voltar chama aoVoltar', async () => {
    const p = props();
    await montar(p);
    await clicar(porRotulo('Voltar para o mural'));
    expect(p.aoVoltar).toHaveBeenCalledTimes(1);
  });

  it('a tecla Esc chama aoVoltar', async () => {
    const p = props();
    await montar(p);
    await teclar(document.body, 'Escape');
    expect(p.aoVoltar).toHaveBeenCalledTimes(1);
  });
});
