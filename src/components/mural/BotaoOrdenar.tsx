import { ArrowDownUp } from 'lucide-react';
import type { OpcaoAba } from '../ui/AlternadorAba';
import { Seletor } from '../ui/Seletor';
import BotaoTag from './BotaoTag';

export interface BotaoOrdenarProps<O extends string> {
  modoOrdem: O;
  opcoesOrdem: readonly OpcaoAba<O>[];
  aoMudarOrdem: (modo: O) => void;
  /** Botão Tag logo depois: o mesmo filtro da lateral. Sem tags em uso, não aparece. */
  tags?: string[];
  tagAtiva?: string | null;
  aoEscolherTag?: (tag: string | null) => void;
}

/**
 * Botão Ordenar da barra do PC: ícone, nome da ordem atual e seta; abre a lista das ordens
 * (listbox do Seletor, com check na escolhida, setas, Esc e clique fora). Carrega depois do
 * primeiro desenho: o Seletor fica fora do boot e a barra mostra um gatilho igual enquanto isso.
 * O botão Tag vem no mesmo pedaço sob demanda, logo à direita.
 */
export default function BotaoOrdenar<O extends string>(p: BotaoOrdenarProps<O>) {
  return (
    <>
    <Seletor
      rotulo="Ordem dos laços"
      valor={p.modoOrdem}
      opcoes={p.opcoesOrdem.map((opcao) => ({ valor: opcao.id, rotulo: opcao.rotulo }))}
      aoEscolher={p.aoMudarOrdem}
      title="Ordenar os laços"
      conteudoGatilho={<ConteudoGatilhoOrdenar rotulo={rotuloDaOrdem(p.opcoesOrdem, p.modoOrdem)} />}
    />
    {p.tags?.length && p.aoEscolherTag ? (
      <BotaoTag tags={p.tags} tagAtiva={p.tagAtiva ?? null} aoEscolherTag={p.aoEscolherTag} />
    ) : null}
    </>
  );
}

function rotuloDaOrdem<O extends string>(opcoes: readonly OpcaoAba<O>[], modo: O) {
  return opcoes.find((opcao) => opcao.id === modo)?.rotulo ?? 'Ordenar';
}

function ConteudoGatilhoOrdenar({ rotulo }: { rotulo: string }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5">
      <ArrowDownUp aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
      <span className="truncate">{rotulo}</span>
    </span>
  );
}
