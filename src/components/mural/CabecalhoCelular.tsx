import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { Bell, ChevronDown, MoreVertical, Search, X } from 'lucide-react';
import { mesmaTag } from '../../contracts/tags';
import { IconeDaTag } from '../tags/IconeDaTag';
import type { OpcaoAba } from '../ui/AlternadorAba';
import { CampoTexto } from '../ui/CampoTexto';
import { Chip } from '../ui/Chip';

interface Props<T extends string, O extends string> {
  busca: string;
  aoBuscar: (valor: string) => void;
  aba: T;
  opcoesAba: ReadonlyArray<OpcaoAba<T>>;
  aoMudarAba: (aba: T) => void;
  totalHoje: number;
  aoAbrirHoje: () => void;
  modoOrdem: O;
  opcoesOrdem: ReadonlyArray<OpcaoAba<O>>;
  aoMudarOrdem: (modo: O) => void;
  somAtivo: boolean;
  aoAlternarSom: () => void;
  tema: 'claro' | 'escuro';
  aoAlternarTema: () => void;
  controleConta?: ReactNode;
  /** Item Conectar IA do menu (no /app leva ao tutorial do site). */
  aoConectarIa?: () => void;
  /** Gatilho do filtro de pasta, no lugar de "Todos os laços" (o rótulo mostra a pasta escolhida). */
  seletorPasta?: ReactNode;
  aoGerenciarPastas?: () => void;
  /** Tags em uso: viram chips na faixa de filtros, depois das abas de estado. */
  tags: string[];
  tagAtiva: string | null;
  aoEscolherTag: (tag: string | null) => void;
  aoGerenciarTags?: () => void;
}

const MenuOpcoesMural = lazy(() => import('./MenuOpcoesMural'));
const ICONE =
  'inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink-secondary hover:bg-hover focus-visible:outline-2 focus-visible:outline-brand cursor-pointer';

/**
 * Cabeçalho do mural abaixo de 640px: a pasta como título, pesquisa, Hoje e menu numa linha;
 * logo abaixo, uma faixa rolável de chips com o estado dos laços e as tags.
 */
export default function CabecalhoCelular<T extends string, O extends string>(p: Props<T, O>) {
  const [buscando, setBuscando] = useState(p.busca !== '');
  const [menuAberto, setMenuAberto] = useState(false);
  const gatilhoMenu = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!menuAberto) return;
    const aoTeclar = (evento: KeyboardEvent) => {
      if (evento.key !== 'Escape') return;
      setMenuAberto(false);
      gatilhoMenu.current?.focus();
    };
    window.addEventListener('keydown', aoTeclar);
    return () => window.removeEventListener('keydown', aoTeclar);
  }, [menuAberto]);

  const fecharMenu = (acao?: () => void) => {
    setMenuAberto(false);
    gatilhoMenu.current?.focus();
    acao?.();
  };

  return (
    <header className="sticky top-0 z-30 bg-canvas">
      <h1 className="sr-only">Lembretes</h1>
      <div className="flex h-[52px] items-center gap-1 pl-3 pr-2 pt-2">
        {buscando ? (
          <div className="flex-1">
            <CampoTexto
              value={p.busca}
              onChange={(ev) => p.aoBuscar(ev.target.value)}
              placeholder="Pesquisar nos seus laços"
              aria-label="Pesquisar nos laços"
              autoFocus
              iconeEsquerda={<Search aria-hidden="true" className="h-4 w-4" />}
            />
          </div>
        ) : (
          <div className="flex min-w-0 flex-1 items-center">
            {p.seletorPasta ? (
              <div className="flex min-w-0">{p.seletorPasta}</div>
            ) : (
              <p className="flex items-center gap-1.5 text-lg font-semibold text-ink">
                Todos os laços <ChevronDown aria-hidden="true" className="h-4 w-4" />
              </p>
            )}
          </div>
        )}
        <button
          type="button"
          className={ICONE}
          aria-label={buscando ? 'Fechar pesquisa' : 'Pesquisar nos laços'}
          onClick={() => {
            if (buscando) p.aoBuscar('');
            setBuscando(!buscando);
          }}
        >
          {buscando ? <X aria-hidden="true" className="h-5 w-5" /> : <Search aria-hidden="true" className="h-5 w-5" />}
        </button>
        <button
          type="button"
          className={`relative ${ICONE}`}
          aria-label={p.totalHoje === 1 ? 'Hoje, 1 laço' : `Hoje, ${p.totalHoje} laços`}
          onClick={p.aoAbrirHoje}
        >
          <Bell aria-hidden="true" className="h-5 w-5" />
          {p.totalHoje > 0 && (
            <span aria-hidden="true" className="absolute right-1 top-1.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-brand px-1 text-[11px] font-semibold text-ink-on-accent">
              {p.totalHoje > 99 ? '99+' : p.totalHoje}
            </span>
          )}
        </button>
        <div className="relative">
          <button
            ref={gatilhoMenu}
            type="button"
            className={ICONE}
            aria-label="Mais opções: pastas, tags, ordem, som e tema"
            aria-haspopup="true"
            aria-expanded={menuAberto}
            aria-controls="menu-mural-celular"
            onClick={() => setMenuAberto(!menuAberto)}
          >
            <MoreVertical aria-hidden="true" className="h-5 w-5" />
          </button>
          {menuAberto && (
            <>
              <div aria-hidden="true" className="fixed inset-0 z-40" onClick={() => fecharMenu()} />
              <Suspense fallback={null}>
                <MenuOpcoesMural
                  celular
                  id="menu-mural-celular"
                  modoOrdem={p.modoOrdem}
                  opcoesOrdem={p.opcoesOrdem}
                  aoMudarOrdem={p.aoMudarOrdem as (modo: string) => void}
                  tags={p.tags}
                  tagAtiva={p.tagAtiva}
                  aoEscolherTag={p.aoEscolherTag}
                  somAtivo={p.somAtivo}
                  tema={p.tema}
                  fechar={fecharMenu}
                  aoAlternarSom={p.aoAlternarSom}
                  aoAlternarTema={p.aoAlternarTema}
                  aoGerenciarPastas={p.aoGerenciarPastas}
                  aoGerenciarTags={p.aoGerenciarTags}
                  aoConectarIa={p.aoConectarIa}
                  rodape={p.controleConta && <div className="border-t border-border-subtle px-1 pt-2">{p.controleConta}</div>}
                />
              </Suspense>
            </>
          )}
        </div>
      </div>
      <div className="flex items-center gap-2 overflow-x-auto px-4 pb-2.5 pt-2 [scrollbar-width:none]">
        <div role="group" aria-label="Estado dos laços" className="flex shrink-0 gap-2">
          {p.opcoesAba.map((opcao) => {
            const ativa = opcao.id === p.aba;
            return (
              <Chip key={opcao.id} selecionado={ativa} onClick={() => p.aoMudarAba(opcao.id)}>
                {opcao.rotulo}
                {ativa && opcao.contador !== undefined && <span>{opcao.contador}</span>}
              </Chip>
            );
          })}
        </div>
        {p.tags.length > 0 && (
          <>
            <span aria-hidden="true" className="h-5 w-px shrink-0 bg-border-strong" />
            <div role="group" aria-label="Filtrar por tag" className="flex shrink-0 gap-2">
              {p.tags.map((tag) => {
                const ativa = p.tagAtiva !== null && mesmaTag(p.tagAtiva, tag);
                return (
                  <Chip key={tag} tag={tag} selecionado={ativa} onClick={() => p.aoEscolherTag(ativa ? null : tag)}>
                    <IconeDaTag nome={tag} />
                    #{tag}
                  </Chip>
                );
              })}
            </div>
          </>
        )}
      </div>
    </header>
  );
}
