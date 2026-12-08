import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowDownUp, BellRing, ChevronDown, Menu, Moon, MoreVertical, Search, Sun, X } from 'lucide-react';
import type { OpcaoAba } from '../ui/AlternadorAba';
import { Botao } from '../ui/Botao';
import { CampoTexto } from '../ui/CampoTexto';
import type { BotaoOrdenarProps } from './BotaoOrdenar';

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
  /** Botão Tag ao lado do Ordenar: o mesmo filtro da lateral. Sem tags em uso, não aparece. */
  tags?: string[];
  tagAtiva?: string | null;
  aoEscolherTag?: (tag: string | null) => void;
  /** Só onde o atalho flutuante existe. */
  rotuloAtalho?: string;
  aoConfigurarAtalho?: () => void;
  aoConectarIa?: () => void;
  somAtivo: boolean;
  aoAlternarSom: () => void;
  tema: 'claro' | 'escuro';
  aoAlternarTema: () => void;
  /** Item extra do menu (ex.: procurar atualização no app nativo). */
  itemExtra?: ReactNode;
}

const MenuOpcoesMural = lazy(() => import('./MenuOpcoesMural'));
// Traz junto o botão Tag (mesmo pedaço sob demanda, para não pesar no boot).
const BotaoOrdenar = lazy(() => import('./BotaoOrdenar'));

/** Desenho igual ao gatilho do Seletor enquanto o BotaoOrdenar carrega, para a barra não pular. */
function GatilhoOrdenarProvisorio({ rotulo }: { rotulo: string }) {
  return (
    <span aria-hidden="true" className="inline-flex h-8 min-w-0 shrink-0 items-center gap-1.5 rounded-lg border border-border-subtle bg-subtle px-3 text-xs font-medium text-ink">
      <ArrowDownUp className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
      <span className="truncate">{rotulo}</span>
      <ChevronDown className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
    </span>
  );
}

/** Barra de 60px do mural no PC: busca e os botões Ordenar e Tag à esquerda; "para hoje" e o menu de opções à direita. */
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
      <Suspense fallback={<GatilhoOrdenarProvisorio rotulo={p.opcoesOrdem.find((opcao) => opcao.id === p.modoOrdem)?.rotulo ?? 'Ordenar'} />}>
        <BotaoOrdenar {...(p as unknown as BotaoOrdenarProps<string>)} />
      </Suspense>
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
        <Botao
          variante="fantasma"
          apenasIcone
          aria-label={p.tema === 'claro' ? 'Mudar para tema escuro' : 'Mudar para tema claro'}
          title={p.tema === 'claro' ? 'Tema escuro' : 'Tema claro'}
          onClick={p.aoAlternarTema}
        >
          {p.tema === 'claro' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
        </Botao>
        <div ref={caixa} className="relative">
          <Botao
            variante="fantasma"
            apenasIcone
            aria-label="Mais opções: atalho e som"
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
              <Suspense fallback={null}>
                <MenuOpcoesMural
                  id="menu-mural-pc"
                  somAtivo={p.somAtivo}
                  tema={p.tema}
                  fechar={fechar}
                  aoAlternarSom={p.aoAlternarSom}
                  rotuloAtalho={p.rotuloAtalho}
                  aoConfigurarAtalho={p.aoConfigurarAtalho}
                  aoConectarIa={p.aoConectarIa}
                  rodape={p.itemExtra && <div onClick={() => setMenuAberto(false)}>{p.itemExtra}</div>}
                />
              </Suspense>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
