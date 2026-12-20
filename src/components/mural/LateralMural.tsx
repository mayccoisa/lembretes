import { lazy, Suspense, type ReactNode } from 'react';
import { BellRing, Folder, FolderPlus, Inbox, Layers, RotateCcw, CalendarClock, Settings2 } from 'lucide-react';
import { MarcaLembretes } from '../arte/LogoLembretes';
import { IconeDaTag } from '../tags/IconeDaTag';
import { Chip } from '../ui/Chip';
import { ItemNavegacao } from '../ui/ItemNavegacao';
import type { OpcaoAba } from '../ui/AlternadorAba';
import { ALVO_SEM_PASTA, type FiltroPasta, type Pasta } from '../../contracts/pastas';

const PainelGerenciarPastas = lazy(() =>
  import('./PainelGerenciarPastas').then((m) => ({ default: m.PainelGerenciarPastas })),
);

type Aba = 'entrada' | 'ativo' | 'agendado' | 'desfeito';

interface LateralMuralProps {
  /** Entre 640 e 900px a lateral vira gaveta: só aparece aberta pelo botão da barra. */
  aberta: boolean;
  aba: Aba;
  opcoesAba: OpcaoAba<Aba>[];
  somenteHoje: boolean;
  totalHoje: number;
  aoIrPara: (aba: Aba, somenteHoje?: boolean) => void;
  pastas: Pasta[];
  filtroPasta: FiltroPasta;
  aoFiltrarPasta: (filtro: FiltroPasta) => void;
  contarLacosNaPasta: (pastaId: string) => number;
  /** Pasta sob o cursor enquanto um laço é arrastado do mural (acende o item). */
  pastaAlvoArrasto?: string | null;
  gerenciarPastasAberto: boolean;
  aoMudarGerenciarPastas: (aberto: boolean) => void;
  aoCriarPasta: (nome: string) => Promise<unknown>;
  aoRenomearPasta: (id: string, nome: string) => Promise<unknown>;
  aoApagarPasta: (id: string) => Promise<void>;
  tags: string[];
  tagAtiva: string | null;
  aoEscolherTag: (tag: string | null) => void;
  aoGerenciarTags?: () => void;
  /** A página de tags está aberta: só "Gerenciar tags" fica selecionado. */
  naPaginaTags?: boolean;
  controleConta?: ReactNode;
  /** Convite "Conecte sua IA" (ou a linha "IA conectada"), logo acima da conta. */
  cartaoIa?: ReactNode;
}

const ICONE_ABA: Record<Aba, ReactNode> = {
  entrada: <Inbox className="h-4 w-4" />,
  ativo: <Layers className="h-4 w-4" />,
  agendado: <CalendarClock className="h-4 w-4" />,
  desfeito: <RotateCcw className="h-4 w-4" />,
};

const TITULO_SECAO = 'px-2.5 pb-1 text-[11px] font-medium uppercase tracking-wider text-ink-muted';

/** Lateral fixa do mural no PC: marca, visões, pastas, tags e a conta no rodapé. */
export default function LateralMural(p: LateralMuralProps) {
  // LI-1: só um lugar fica selecionado; com pasta aberta nenhuma visão acende.
  const semPastaAberta = p.filtroPasta.tipo === 'todas';
  const pastaSelecionada = (id: string) => p.filtroPasta.tipo === 'pasta' && p.filtroPasta.id === id;
  return (
    <aside
      aria-label="Navegação do mural"
      className={`fixed inset-y-0 left-0 z-50 w-58 flex-col border-r border-border-subtle bg-panel min-[900px]:z-40 min-[900px]:flex ${p.aberta ? 'flex shadow-[var(--shadow-elevated)] min-[900px]:shadow-none' : 'hidden'}`}
    >
      <div className="flex h-15 shrink-0 items-center gap-2.5 px-4">
        <MarcaLembretes tamanho={28} />
      </div>

      <nav aria-label="Visões e filtros" className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-2 py-2">
        <div className="flex flex-col gap-0.5">
          {p.opcoesAba.map((opcao) => (
            <div key={opcao.id} className="contents">
              <ItemNavegacao
                icone={ICONE_ABA[opcao.id]}
                contagem={opcao.contador}
                selecionado={!p.naPaginaTags && semPastaAberta && p.aba === opcao.id && !(opcao.id === 'ativo' && p.somenteHoje)}
                onClick={() => p.aoIrPara(opcao.id, false)}
              >
                {opcao.id === 'ativo' ? 'Todos os laços' : opcao.rotulo}
              </ItemNavegacao>
              {opcao.id === 'ativo' && (
                <ItemNavegacao
                  icone={<BellRing className="h-4 w-4" />}
                  contagem={p.totalHoje}
                  contagemDestaque
                  selecionado={!p.naPaginaTags && semPastaAberta && p.aba === 'ativo' && p.somenteHoje}
                  onClick={() => p.aoIrPara('ativo', true)}
                >
                  Hoje
                </ItemNavegacao>
              )}
            </div>
          ))}
        </div>

        <div className="flex flex-col gap-0.5">
          <div className="flex items-center justify-between pe-1">
            <h2 className={TITULO_SECAO}>Pastas</h2>
          </div>
          {p.pastas.map((pasta) => (
            <ItemNavegacao
              key={pasta.id}
              icone={<Folder className="h-4 w-4" />}
              contagem={p.contarLacosNaPasta(pasta.id)}
              data-pasta-alvo={pasta.id}
              alvoAceso={p.pastaAlvoArrasto === pasta.id}
              selecionado={!p.naPaginaTags && pastaSelecionada(pasta.id)}
              onClick={() => p.aoFiltrarPasta({ tipo: 'pasta', id: pasta.id })}
            >
              {pasta.nome}
            </ItemNavegacao>
          ))}
          {p.pastas.length > 0 && (
            <ItemNavegacao
              icone={<Folder className="h-4 w-4" />}
              selecionado={!p.naPaginaTags && p.filtroPasta.tipo === 'sem-pasta'}
              data-pasta-alvo={ALVO_SEM_PASTA}
              alvoAceso={p.pastaAlvoArrasto === ALVO_SEM_PASTA}
              onClick={() => p.aoFiltrarPasta({ tipo: 'sem-pasta' })}
            >
              Sem pasta
            </ItemNavegacao>
          )}
          <ItemNavegacao
            icone={p.pastas.length > 0 ? <Settings2 className="h-4 w-4" /> : <FolderPlus className="h-4 w-4" />}
            aria-expanded={p.gerenciarPastasAberto}
            onClick={() => p.aoMudarGerenciarPastas(!p.gerenciarPastasAberto)}
          >
            {p.pastas.length > 0 ? 'Gerenciar pastas' : 'Nova pasta'}
          </ItemNavegacao>
        </div>

        {(p.tags.length > 0 || p.aoGerenciarTags) && (
          <div className="flex flex-col gap-1.5">
            <h2 className={TITULO_SECAO}>Tags</h2>
            {p.tags.length > 0 && <div role="group" aria-label="Filtrar por tag" className="flex flex-wrap gap-1.5 px-1.5">
              {p.tags.map((tag) => (
                <Chip key={tag} tag={tag} selecionado={p.tagAtiva === tag} onClick={() => p.aoEscolherTag(p.tagAtiva === tag ? null : tag)}>
                  <IconeDaTag nome={tag} />
                  #{tag}
                </Chip>
              ))}
            </div>}
            {p.aoGerenciarTags && (
              <ItemNavegacao icone={<Settings2 className="h-4 w-4" />} selecionado={p.naPaginaTags} onClick={p.aoGerenciarTags}>
                Gerenciar tags
              </ItemNavegacao>
            )}
          </div>
        )}
      </nav>

      {p.cartaoIa && <div className="shrink-0 px-2 pb-2">{p.cartaoIa}</div>}

      {p.controleConta && (
        <div className="shrink-0 border-t border-border-subtle p-2">{p.controleConta}</div>
      )}

      {p.gerenciarPastasAberto && (
        // Âncora fixa à direita da lateral: o painel não fica cortado pela rolagem da navegação.
        <div className="fixed left-60 top-14 z-40">
          <Suspense fallback={null}>
            <PainelGerenciarPastas
              pastas={p.pastas}
              contarLacos={p.contarLacosNaPasta}
              aoCriar={p.aoCriarPasta}
              aoRenomear={p.aoRenomearPasta}
              aoApagar={p.aoApagarPasta}
              aoFechar={() => p.aoMudarGerenciarPastas(false)}
            />
          </Suspense>
        </div>
      )}
    </aside>
  );
}
