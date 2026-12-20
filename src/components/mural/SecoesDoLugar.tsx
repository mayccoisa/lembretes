import { useState, type ReactNode } from 'react';
import { CalendarClock, ChevronDown, ChevronRight } from 'lucide-react';
import { IconeLacinhoDiscreto } from '../arte/IconeLacinhoDiscreto';
import type { Laco } from '../../contracts/laco';
import { secoesDaPasta, separarHoje, type IdSecaoPasta } from '../../contracts/lugares';

interface Comum {
  muralAtivos: (fixados: Laco[], outros: Laco[]) => ReactNode;
  gradeCartoes: (lista: Laco[]) => ReactNode;
}

type SecoesDoLugarProps =
  | (Comum & { tipo: 'proximos'; lacos: Laco[]; grade: (lista: Laco[]) => ReactNode })
  | (Comum & { tipo: 'desfeitos'; lacos: Laco[]; grade: (lista: Laco[]) => ReactNode })
  | (Comum & { tipo: 'hoje'; fixados: Laco[]; outros: Laco[]; estaAtrasado: (laco: Laco) => boolean })
  | (Comum & {
      tipo: 'pasta';
      grupos: Record<IdSecaoPasta, Laco[]>;
      semPasta: boolean;
      filtrando: boolean;
      gradeEntrada: (lista: Laco[]) => ReactNode;
      gradeProximos: (lista: Laco[]) => ReactNode;
    });

const TITULO = 'px-1 text-[11px] font-semibold uppercase tracking-wider text-ink-muted';

function TituloSecao({ rotulo, total }: { rotulo: string; total: number }) {
  return (
    <h3 className={TITULO}>
      {rotulo} ({total})
    </h3>
  );
}

/** Seções do lugar aberto: Hoje com atrasados no topo (LI-5) e pasta com tudo dela (LI-2). */
export default function SecoesDoLugar(p: SecoesDoLugarProps) {
  const [desfeitosAbertos, setDesfeitosAbertos] = useState(false);

  if (p.tipo === 'proximos') {
    if (p.lacos.length === 0) {
      return (
        <div className="flex flex-col items-center justify-center py-16 text-center space-y-3">
          <CalendarClock className="h-8 w-8 text-ink-muted" />
          <h2 className="text-base font-semibold text-ink">Nenhum recorrente aguardando próximo ciclo</h2>
          <p className="max-w-sm text-xs text-ink-muted leading-relaxed">
            Quando você desfaz hoje um laço recorrente, ele descansa aqui e volta sozinho para
            Ativos quando chegar o próximo ciclo.
          </p>
        </div>
      );
    }
    return (
      <section aria-label="Laços recorrentes aguardando próximo ciclo" className="space-y-3">
        <div className="flex items-center gap-2 px-1">
          <CalendarClock className="h-3.5 w-3.5 text-ink-muted" />
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            Concluídos hoje · Voltam automaticamente no próximo ciclo ({p.lacos.length})
          </h2>
        </div>
        {p.grade(p.lacos)}
      </section>
    );
  }

  if (p.tipo === 'desfeitos') {
    if (p.lacos.length === 0) {
      return (
        <div className="flex flex-col items-center justify-center py-16 text-center space-y-3">
          <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-subtle">
            <IconeLacinhoDiscreto tamanho={22} corTracoCss="var(--text-muted)" />
          </span>
          <h2 className="text-base font-semibold text-ink">Nenhum laço desfeito ainda</h2>
          <p className="max-w-sm text-xs text-ink-muted leading-relaxed">
            Quando você concluir uma lembrança puxando ou clicando no laço do card, ela vem
            descansar aqui caso queira reamarrar depois.
          </p>
        </div>
      );
    }
    return (
      <section aria-label="Laços desfeitos" className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            Laços já desfeitos ({p.lacos.length})
          </h2>
        </div>
        {p.grade(p.lacos)}
      </section>
    );
  }

  if (p.tipo === 'hoje') {
    const fixados = separarHoje(p.fixados, p.estaAtrasado);
    const outros = separarHoje(p.outros, p.estaAtrasado);
    const atrasados = [...fixados.atrasados, ...outros.atrasados];
    const deHoje = fixados.hoje.length + outros.hoje.length;
    return (
      <div className="space-y-6">
        {atrasados.length > 0 && (
          <section aria-label="Atrasados" className="space-y-3">
            <TituloSecao rotulo="Atrasados" total={atrasados.length} />
            {p.gradeCartoes(atrasados)}
          </section>
        )}
        {deHoje > 0 && (
          <section aria-label="Hoje" className="space-y-3">
            {atrasados.length > 0 && <TituloSecao rotulo="Hoje" total={deHoje} />}
            {p.muralAtivos(fixados.hoje, outros.hoje)}
          </section>
        )}
      </div>
    );
  }

  const secoes = secoesDaPasta(p.grupos);
  if (secoes.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center space-y-3">
        <h2 className="text-base font-semibold text-ink">
          {p.filtrando ? 'Nenhum laço combina com esse filtro' : p.semPasta ? 'Todo laço já está numa pasta' : 'Nenhum laço nesta pasta'}
        </h2>
        <p className="max-w-sm text-xs text-ink-muted leading-relaxed">
          {p.filtrando
            ? 'Tente outro termo, limpe a pesquisa ou tire a tag ao lado do título.'
            : p.semPasta
              ? 'Os laços sem pasta aparecem aqui.'
              : 'Amarre um laço com a pasta aberta ou mova um laço para cá pela edição, no campo Pasta.'}
        </p>
      </div>
    );
  }

  const temAtivos = p.grupos.fixados.length > 0 || p.grupos.ativos.length > 0;
  return (
    <div className="space-y-6">
      {p.grupos.entrada.length > 0 && (
        <section aria-label="Entrada" className="space-y-3">
          <TituloSecao rotulo="Entrada" total={p.grupos.entrada.length} />
          {p.gradeEntrada(p.grupos.entrada)}
        </section>
      )}
      {/* Fixados e Ativos: o mural ordenável já separa "Fixados no topo" e "Outros laços". */}
      {temAtivos && p.muralAtivos(p.grupos.fixados, p.grupos.ativos)}
      {p.grupos.proximos.length > 0 && (
        <section aria-label="Próximos" className="space-y-3">
          <TituloSecao rotulo="Próximos" total={p.grupos.proximos.length} />
          {p.gradeProximos(p.grupos.proximos)}
        </section>
      )}
      {p.grupos.desfeitos.length > 0 && (
        <section aria-label="Desfeitos" className="space-y-3">
          <button
            type="button"
            aria-expanded={desfeitosAbertos}
            onClick={() => setDesfeitosAbertos(!desfeitosAbertos)}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg px-1 text-[11px] font-semibold uppercase tracking-wider text-ink-muted hover:bg-hover celular:h-11"
          >
            {desfeitosAbertos ? <ChevronDown aria-hidden="true" className="h-3.5 w-3.5" /> : <ChevronRight aria-hidden="true" className="h-3.5 w-3.5" />}
            {desfeitosAbertos ? 'Esconder desfeitos' : 'Mostrar desfeitos'} ({p.grupos.desfeitos.length})
          </button>
          {desfeitosAbertos && p.gradeCartoes(p.grupos.desfeitos)}
        </section>
      )}
    </div>
  );
}
