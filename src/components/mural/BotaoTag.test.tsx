import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FILTRO_TODAS } from '../../contracts/pastas';
import BarraSuperiorPC from './BarraSuperiorPC';
import LateralMural from './LateralMural';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Modo = 'manual' | 'recentes' | 'data';
const OPCOES = [
  { id: 'manual', rotulo: 'Minha ordem' },
  { id: 'recentes', rotulo: 'Data de criação' },
  { id: 'data', rotulo: 'Data do lembrete' },
] as const;

let tagVista: string | null = null;

/** Como o App: um só estado `tagAtiva` alimenta a lateral e o botão Tag da barra. */
function MuralDeTeste({ tags }: { tags: string[] }) {
  const [tagAtiva, setTagAtiva] = useState<string | null>(null);
  tagVista = tagAtiva;
  return (
    <>
      <LateralMural
        aberta aba="ativo" opcoesAba={[{ id: 'ativo', rotulo: 'Todos' }]} somenteHoje={false} totalHoje={0} aoIrPara={() => {}}
        pastas={[]} filtroPasta={FILTRO_TODAS} aoFiltrarPasta={() => {}} contarLacosNaPasta={() => 0}
        gerenciarPastasAberto={false} aoMudarGerenciarPastas={() => {}}
        aoCriarPasta={async () => undefined} aoRenomearPasta={async () => undefined} aoApagarPasta={async () => {}}
        tags={tags} tagAtiva={tagAtiva} aoEscolherTag={setTagAtiva}
      />
      <BarraSuperiorPC<Modo>
        busca="" aoBuscar={() => {}} totalHoje={0} aoAbrirHoje={() => {}} aoAbrirLateral={() => {}}
        modoOrdem="manual" opcoesOrdem={OPCOES} aoMudarOrdem={() => {}}
        tags={tags} tagAtiva={tagAtiva} aoEscolherTag={setTagAtiva}
        somAtivo tema="claro" aoAlternarSom={() => {}} aoAlternarTema={() => {}}
      />
    </>
  );
}

describe('botão Tag da barra do PC', () => {
  let raiz: Root;
  let area: HTMLDivElement;

  const botaoTag = () => area.querySelector<HTMLButtonElement>('button[aria-label^="Filtrar por tag"]');
  const chipLateral = (tag: string) =>
    Array.from(area.querySelectorAll<HTMLButtonElement>('aside [aria-label="Filtrar por tag"] button')).find((b) => b.textContent === `#${tag}`)!;
  const limpar = () => area.querySelector<HTMLButtonElement>('button[aria-label^="Limpar filtro da tag"]');
  const clicar = (alvo: Element) => act(() => { alvo.dispatchEvent(new MouseEvent('click', { bubbles: true })); });

  async function desenhar(tags: string[]) {
    act(() => raiz.render(<MuralDeTeste tags={tags} />));
    // O botão Tag vem no pedaço sob demanda do Ordenar.
    await act(async () => { await import('./BotaoOrdenar'); });
  }

  beforeEach(() => {
    tagVista = null;
    area = document.createElement('div');
    document.body.append(area);
    raiz = createRoot(area);
  });

  afterEach(() => {
    act(() => raiz.unmount());
    area.remove();
    vi.unstubAllGlobals();
  });

  it('não aparece sem tags em uso', async () => {
    await desenhar([]);
    expect(botaoTag()).toBeNull();
  });

  it('escolher no botão marca a mesma tag na lateral, e o X limpa os dois', async () => {
    await desenhar(['casa', 'trabalho']);
    expect(botaoTag()!.textContent).toContain('Tag');
    clicar(botaoTag()!);
    const opcoes = Array.from(area.querySelectorAll<HTMLLIElement>('[role="option"]'));
    expect(opcoes.map((o) => o.textContent)).toEqual(['#casa', '#trabalho']);
    clicar(opcoes[1]);
    expect(tagVista).toBe('trabalho');
    expect(botaoTag()!.textContent).toContain('#trabalho');
    expect(chipLateral('trabalho').getAttribute('aria-pressed')).toBe('true');
    expect(chipLateral('casa').getAttribute('aria-pressed')).toBe('false');

    clicar(limpar()!);
    expect(tagVista).toBeNull();
    expect(chipLateral('trabalho').getAttribute('aria-pressed')).toBe('false');
    expect(limpar()).toBeNull();
  });

  it('escolher na lateral aparece no botão, uma tag por vez', async () => {
    await desenhar(['casa', 'trabalho']);
    clicar(chipLateral('casa'));
    expect(botaoTag()!.textContent).toContain('#casa');
    clicar(botaoTag()!);
    const marcada = area.querySelector<HTMLLIElement>('[role="option"][aria-selected="true"]')!;
    expect(marcada.textContent).toBe('#casa');
    clicar(Array.from(area.querySelectorAll<HTMLLIElement>('[role="option"]'))[1]);
    expect(tagVista).toBe('trabalho');
    expect(chipLateral('casa').getAttribute('aria-pressed')).toBe('false');
    expect(chipLateral('trabalho').getAttribute('aria-pressed')).toBe('true');
  });
});
