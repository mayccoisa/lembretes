import { lazy, Suspense } from 'react';
import { ArrowDownUp, ChevronDown, X } from 'lucide-react';
import type { OpcaoAba } from '../ui/AlternadorAba';
import { Chip } from '../ui/Chip';

const BotaoOrdenar = lazy(() => import('./BotaoOrdenar'));

/** Desenho igual ao gatilho do Seletor enquanto o BotaoOrdenar carrega, para a linha não pular. */
function GatilhoOrdenarProvisorio({ rotulo }: { rotulo: string }) {
  return (
    <span aria-hidden="true" className="inline-flex h-8 min-w-0 shrink-0 items-center gap-1.5 rounded-lg border border-border-subtle bg-subtle px-3 text-xs font-medium text-ink celular:h-11">
      <ArrowDownUp className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
      <span className="truncate">{rotulo}</span>
      <ChevronDown className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
    </span>
  );
}

export interface LinhaTituloLugarProps<O extends string> {
  titulo: string;
  contagem: string;
  /** Tag filtrando por cima do lugar (LI-3): vira chip removível ao lado do título. */
  tagAtiva: string | null;
  aoLimparTag: () => void;
  /** Ordem do lugar (LI-4). Sem opções, o lugar não oferece ordenar. */
  modoOrdem?: O;
  opcoesOrdem?: readonly OpcaoAba<O>[];
  aoMudarOrdem?: (modo: O) => void;
}

/** Título do lugar aberto, com a tag ativa e o botão Ordenar do lugar, no PC e no celular. */
export default function LinhaTituloLugar<O extends string>(p: LinhaTituloLugarProps<O>) {
  const rotuloOrdem = p.opcoesOrdem?.find((opcao) => opcao.id === p.modoOrdem)?.rotulo ?? 'Ordenar';
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 px-1">
      {/* No celular o nome do lugar já está no topo: aqui fica só a contagem. */}
      <h2 className="text-base font-semibold text-ink celular:sr-only">{p.titulo}</h2>
      <span className="text-[13px] text-ink-muted tabular-nums">
        {p.contagem}
        <span className="hidden celular:inline">{p.contagem === '1' ? ' laço' : ' laços'}</span>
      </span>
      {p.tagAtiva && (
        <Chip tag={p.tagAtiva} selecionado onClick={p.aoLimparTag} aria-label={`Tirar o filtro da tag ${p.tagAtiva}`}>
          #{p.tagAtiva}
          <X aria-hidden="true" className="h-3.5 w-3.5" />
        </Chip>
      )}
      {p.modoOrdem && p.opcoesOrdem && p.aoMudarOrdem && (
        <div className="ms-auto">
          <Suspense fallback={<GatilhoOrdenarProvisorio rotulo={rotuloOrdem} />}>
            <BotaoOrdenar modoOrdem={p.modoOrdem} opcoesOrdem={p.opcoesOrdem} aoMudarOrdem={p.aoMudarOrdem as (modo: string) => void} />
          </Suspense>
        </div>
      )}
    </div>
  );
}
