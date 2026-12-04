import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Bell, ChevronDown, Moon, MoreVertical, Search, Sun, Volume2, VolumeX, X, FolderCog } from 'lucide-react';
import { IconeLacinhoDiscreto } from '../arte/IconeLacinhoDiscreto';
import { AlternadorAba, type OpcaoAba } from '../ui/AlternadorAba';
import { CampoTexto } from '../ui/CampoTexto';

interface Props<T extends string, O extends string> {
  tomAtalho: string;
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
  /** Gatilho do filtro de pasta, no lugar de "Todos os laços" (o rótulo mostra a pasta escolhida). */
  seletorPasta?: ReactNode;
  aoGerenciarPastas?: () => void;
}

const ITEM_MENU =
  'flex h-12 w-full items-center gap-3 rounded-lg px-3 text-left text-base text-ink hover:bg-hover focus-visible:outline-2 focus-visible:outline-brand cursor-pointer';
const ICONE =
  'inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink-secondary hover:bg-hover focus-visible:outline-2 focus-visible:outline-brand cursor-pointer';

/** Cabeçalho do mural abaixo de 640px: marca, pesquisa e menu numa linha; abas em pílula logo abaixo. */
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
    <header className="sticky top-0 z-30 border-b border-border-subtle bg-canvas">
      <div className="flex h-14 items-center gap-1 pl-3 pr-1">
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
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <span
              aria-hidden="true"
              style={{ backgroundColor: `var(--atalho-${p.tomAtalho}-bg)` }}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
            >
              <IconeLacinhoDiscreto tamanho={18} corTracoCss={`var(--atalho-${p.tomAtalho}-traco)`} />
            </span>
            <div className="min-w-0 leading-tight">
              <h1 className="text-base font-semibold text-ink">Lembretes</h1>
              {p.seletorPasta ? (
                <div className="-mb-2 -ml-2 -mt-1.5 flex min-w-0">{p.seletorPasta}</div>
              ) : (
                <p className="flex items-center gap-0.5 text-sm text-ink-muted">
                  Todos os laços <ChevronDown aria-hidden="true" className="h-3.5 w-3.5" />
                </p>
              )}
            </div>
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
        <div className="relative">
          <button
            ref={gatilhoMenu}
            type="button"
            className={ICONE}
            aria-label="Mais opções: Hoje, pastas, ordem, som e tema"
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
              <div
                id="menu-mural-celular"
                role="group"
                aria-label="Opções do mural"
                className="absolute right-1 top-12 z-50 flex w-72 flex-col gap-1 rounded-xl border border-border-subtle bg-elevated p-2 shadow-[var(--shadow-elevated)]"
              >
                <button type="button" className={ITEM_MENU} onClick={() => fecharMenu(p.aoAbrirHoje)}>
                  <Bell aria-hidden="true" className="h-5 w-5" /> Hoje ({p.totalHoje})
                </button>
                {p.aoGerenciarPastas && (
                  <button type="button" className={ITEM_MENU} onClick={() => fecharMenu(p.aoGerenciarPastas)}>
                    <FolderCog aria-hidden="true" className="h-5 w-5" /> Gerenciar pastas
                  </button>
                )}
                <div className="px-1 py-1">
                  <AlternadorAba rotulo="Ordem dos laços" valor={p.modoOrdem} aoMudar={p.aoMudarOrdem} opcoes={p.opcoesOrdem} quebrarLinha />
                </div>
                <button type="button" className={ITEM_MENU} onClick={() => fecharMenu(p.aoAlternarSom)}>
                  {p.somAtivo ? <VolumeX aria-hidden="true" className="h-5 w-5" /> : <Volume2 aria-hidden="true" className="h-5 w-5" />}
                  {p.somAtivo ? 'Silenciar som da fita' : 'Ativar som da fita'}
                </button>
                <button type="button" className={ITEM_MENU} onClick={() => fecharMenu(p.aoAlternarTema)}>
                  {p.tema === 'claro' ? <Moon aria-hidden="true" className="h-5 w-5" /> : <Sun aria-hidden="true" className="h-5 w-5" />}
                  {p.tema === 'claro' ? 'Mudar para tema escuro' : 'Mudar para tema claro'}
                </button>
                {p.controleConta && <div className="border-t border-border-subtle px-1 pt-2">{p.controleConta}</div>}
              </div>
            </>
          )}
        </div>
      </div>
      <div className="px-3 pb-2">
        <AlternadorAba rotulo="Estado dos laços" valor={p.aba} aoMudar={p.aoMudarAba} opcoes={p.opcoesAba} />
      </div>
    </header>
  );
}
