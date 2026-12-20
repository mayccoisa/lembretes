import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { Menu, MoreVertical, Search, X } from 'lucide-react';
import type { OpcaoAba } from '../ui/AlternadorAba';
import { CampoTexto } from '../ui/CampoTexto';

interface Props<O extends string> {
  busca: string;
  aoBuscar: (valor: string) => void;
  /** Nome do lugar aberto (LI-6). */
  titulo: string;
  /** Abre a gaveta com a mesma lista da lateral do PC. */
  aoAbrirGaveta: () => void;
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
 * Cabeçalho do mural abaixo de 640px (LI-6): menu da gaveta, nome do lugar, pesquisa e o menu de
 * três pontos numa linha. Lugares e tags vivem na gaveta, igual à lateral do PC.
 */
export default function CabecalhoCelular<O extends string>(p: Props<O>) {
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
      <div className="flex h-[52px] items-center gap-1 pl-1 pr-2 pt-2">
        <button type="button" className={ICONE} aria-label="Abrir lugares e tags" onClick={p.aoAbrirGaveta}>
          <Menu aria-hidden="true" className="h-5 w-5" />
        </button>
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
          <p className="min-w-0 flex-1 truncate text-lg font-semibold text-ink">{p.titulo}</p>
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
    </header>
  );
}
