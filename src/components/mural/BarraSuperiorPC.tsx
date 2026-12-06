import { useEffect, useRef, useState, type ReactNode } from 'react';
import { BellRing, Menu, Moon, MoreVertical, Search, SlidersHorizontal, Sun, Volume2, VolumeX, X } from 'lucide-react';
import { AlternadorAba, type OpcaoAba } from '../ui/AlternadorAba';
import { Botao } from '../ui/Botao';
import { CampoTexto } from '../ui/CampoTexto';

interface BarraSuperiorPCProps<O extends string> {
  busca: string;
  aoBuscar: (texto: string) => void;
  totalHoje: number;
  aoAbrirHoje: () => void;
  /** Abre a lateral em gaveta quando a janela é estreita (640 a 900px). */
  aoAbrirLateral: () => void;
  modoOrdem: O;
  opcoesOrdem: readonly OpcaoAba<O>[];
  aoMudarOrdem: (modo: O) => void;
  /** Só onde o atalho flutuante existe. */
  rotuloAtalho?: string;
  aoConfigurarAtalho?: () => void;
  somAtivo: boolean;
  aoAlternarSom: () => void;
  tema: 'claro' | 'escuro';
  aoAlternarTema: () => void;
  /** Item extra do menu (ex.: procurar atualização no app nativo). */
  itemExtra?: ReactNode;
}

const ITEM_MENU =
  'flex h-8 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[13px] text-ink hover:bg-hover focus-visible:outline-2 focus-visible:outline-brand cursor-pointer';

/** Barra de 60px do mural no PC: busca à esquerda; "para hoje" e o menu de opções à direita. */
export default function BarraSuperiorPC<O extends string>(p: BarraSuperiorPCProps<O>) {
  const [menuAberto, setMenuAberto] = useState(false);
  const caixa = useRef<HTMLDivElement>(null);
  const focarGatilho = () => caixa.current?.querySelector<HTMLButtonElement>('button')?.focus();

  useEffect(() => {
    if (!menuAberto) return;
    const aoTeclar = (evento: KeyboardEvent) => {
      if (evento.key !== 'Escape') return;
      setMenuAberto(false);
      focarGatilho();
    };
    window.addEventListener('keydown', aoTeclar);
    return () => window.removeEventListener('keydown', aoTeclar);
  }, [menuAberto]);

  const fechar = (acao?: () => void) => {
    setMenuAberto(false);
    focarGatilho();
    acao?.();
  };

  return (
    <header className="sticky top-0 z-30 flex h-15 shrink-0 items-center gap-3 border-b border-border-subtle bg-canvas/90 px-6 backdrop-blur-md min-[900px]:ps-64">
        <Botao variante="fantasma" apenasIcone aria-label="Abrir pastas e tags" onClick={p.aoAbrirLateral} className="min-[900px]:hidden">
          <Menu className="h-4 w-4" />
        </Botao>
      <div className="w-full max-w-110 min-w-0">
        <CampoTexto
          value={p.busca}
          onChange={(ev) => p.aoBuscar(ev.target.value)}
          placeholder="Pesquisar nos seus laços"
          aria-label="Pesquisar nos laços"
          iconeEsquerda={<Search className="h-3.5 w-3.5" />}
          acaoDireita={
            p.busca ? (
              <button type="button" onClick={() => p.aoBuscar('')} aria-label="Limpar busca" className="cursor-pointer text-ink-muted hover:text-ink">
                <X className="h-3.5 w-3.5" />
              </button>
            ) : null
          }
        />
      </div>
      <div className="ms-auto flex items-center gap-2">
        {p.totalHoje > 0 && (
          <button
            type="button"
            onClick={p.aoAbrirHoje}
            className="inline-flex h-8 cursor-pointer items-center gap-2 rounded-lg bg-brand-soft px-3 text-[13px] font-medium text-brand-hover transition-colors hover:bg-hover focus-visible:outline-2 focus-visible:outline-brand"
          >
            <BellRing aria-hidden="true" className="h-3.5 w-3.5" />
            {p.totalHoje === 1 ? '1 para hoje' : `${p.totalHoje} para hoje`}
          </button>
        )}
        <div ref={caixa} className="relative">
          <Botao
            variante="fantasma"
            apenasIcone
            aria-label="Mais opções: ordem, atalho, som e tema"
            aria-haspopup="true"
            aria-expanded={menuAberto}
            aria-controls="menu-mural-pc"
            onClick={() => setMenuAberto(!menuAberto)}
          >
            <MoreVertical className="h-4 w-4" />
          </Botao>
          {menuAberto && (
            <>
              <div aria-hidden="true" className="fixed inset-0 z-40" onClick={() => fechar()} />
              <div
                id="menu-mural-pc"
                role="group"
                aria-label="Opções do mural"
                className="absolute right-0 top-10 z-50 flex w-90 flex-col gap-1 rounded-xl border border-border-subtle bg-elevated p-2 shadow-[var(--shadow-elevated)]"
              >
                <div className="px-1 py-1">
                  <AlternadorAba rotulo="Ordem dos laços" valor={p.modoOrdem} aoMudar={p.aoMudarOrdem} opcoes={p.opcoesOrdem} quebrarLinha />
                </div>
                {p.aoConfigurarAtalho && (
                  <button type="button" className={ITEM_MENU} onClick={() => fechar(p.aoConfigurarAtalho)}>
                    <SlidersHorizontal aria-hidden="true" className="h-4 w-4" /> Atalho: {p.rotuloAtalho}
                  </button>
                )}
                <button type="button" className={ITEM_MENU} onClick={() => fechar(p.aoAlternarSom)}>
                  {p.somAtivo ? <VolumeX aria-hidden="true" className="h-4 w-4" /> : <Volume2 aria-hidden="true" className="h-4 w-4" />}
                  {p.somAtivo ? 'Silenciar som da fita' : 'Ativar som da fita'}
                </button>
                <button type="button" className={ITEM_MENU} onClick={() => fechar(p.aoAlternarTema)}>
                  {p.tema === 'claro' ? <Moon aria-hidden="true" className="h-4 w-4" /> : <Sun aria-hidden="true" className="h-4 w-4" />}
                  {p.tema === 'claro' ? 'Mudar para tema escuro' : 'Mudar para tema claro'}
                </button>
                {p.itemExtra && <div onClick={() => setMenuAberto(false)}>{p.itemExtra}</div>}
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
