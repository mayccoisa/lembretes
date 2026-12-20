import type { FiltroPasta } from './pastas';

/**
 * Lugar do mural (LI-1): cada item da lateral é um lugar isolado e só um fica aberto.
 * Escolher um lugar troca o lugar; nunca soma filtro com outro.
 */
export type Lugar =
  | { tipo: 'entrada' }
  | { tipo: 'hoje' }
  | { tipo: 'todos' }
  | { tipo: 'proximos' }
  | { tipo: 'desfeitos' }
  | { tipo: 'pasta'; id: string }
  | { tipo: 'sem-pasta' };

export type AbaDoLugar = 'entrada' | 'ativo' | 'agendado' | 'desfeito';

/** Lê o lugar a partir do estado do mural: a pasta escolhida manda sobre a visão. */
export function lugarAtual(aba: AbaDoLugar, somenteHoje: boolean, filtroPasta: FiltroPasta): Lugar {
  if (filtroPasta.tipo === 'pasta') return { tipo: 'pasta', id: filtroPasta.id };
  if (filtroPasta.tipo === 'sem-pasta') return { tipo: 'sem-pasta' };
  if (aba === 'entrada') return { tipo: 'entrada' };
  if (aba === 'agendado') return { tipo: 'proximos' };
  if (aba === 'desfeito') return { tipo: 'desfeitos' };
  return somenteHoje ? { tipo: 'hoje' } : { tipo: 'todos' };
}

export function ehLugarDePasta(lugar: Lugar): lugar is { tipo: 'pasta'; id: string } | { tipo: 'sem-pasta' } {
  return lugar.tipo === 'pasta' || lugar.tipo === 'sem-pasta';
}

/** Filtro de pasta que vale no lugar: fora de pasta, nenhum. */
export function filtroPastaDoLugar(lugar: Lugar): FiltroPasta {
  if (lugar.tipo === 'pasta') return { tipo: 'pasta', id: lugar.id };
  if (lugar.tipo === 'sem-pasta') return { tipo: 'sem-pasta' };
  return { tipo: 'todas' };
}

/** Chave estável do lugar, usada para guardar a ordem escolhida em cada um. */
export function chaveLugar(lugar: Lugar): string {
  return lugar.tipo === 'pasta' ? `pasta:${lugar.id}` : lugar.tipo;
}

export function mesmoLugar(a: Lugar, b: Lugar): boolean {
  return chaveLugar(a) === chaveLugar(b);
}

/**
 * Ordem do lugar (LI-4): a escolha guardada para o lugar; sem escolha, Hoje começa em
 * vencimento e os demais seguem a escolha global antiga.
 */
export function modoOrdemDoLugar<M extends string>(
  lugar: Lugar,
  ordemPorLugar: Readonly<Record<string, M>> | undefined,
  modoGlobal: M,
  modoVencimento: M
): M {
  const salvo = ordemPorLugar?.[chaveLugar(lugar)];
  if (salvo) return salvo;
  return lugar.tipo === 'hoje' ? modoVencimento : modoGlobal;
}

/** Hoje (LI-5): atrasados numa seção própria no topo, depois o que vence hoje, na ordem recebida. */
export function separarHoje<T>(lacos: ReadonlyArray<T>, estaAtrasado: (laco: T) => boolean): { atrasados: T[]; hoje: T[] } {
  const atrasados: T[] = [];
  const hoje: T[] = [];
  for (const laco of lacos) (estaAtrasado(laco) ? atrasados : hoje).push(laco);
  return { atrasados, hoje };
}

export type IdSecaoPasta = 'entrada' | 'fixados' | 'ativos' | 'proximos' | 'desfeitos';

export const ROTULO_SECAO_PASTA: Record<IdSecaoPasta, string> = {
  entrada: 'Entrada',
  fixados: 'Fixados',
  ativos: 'Ativos',
  proximos: 'Próximos',
  desfeitos: 'Desfeitos',
};

const ORDEM_SECOES_PASTA: IdSecaoPasta[] = ['entrada', 'fixados', 'ativos', 'proximos', 'desfeitos'];

/** Pasta em seções (LI-2): ordem fixa, Desfeitos por último, seção vazia não aparece. */
export function secoesDaPasta<T>(grupos: Record<IdSecaoPasta, ReadonlyArray<T>>): Array<{ id: IdSecaoPasta; rotulo: string; lacos: ReadonlyArray<T> }> {
  return ORDEM_SECOES_PASTA.filter((id) => grupos[id].length > 0).map((id) => ({
    id,
    rotulo: ROTULO_SECAO_PASTA[id],
    lacos: grupos[id],
  }));
}

/** Contador da pasta na lateral: tudo o que ela mostra, sem os excluídos. */
export function contarLacosDaPasta(
  lacos: ReadonlyArray<{ pastaId?: string | null; deletedAt?: string | null }>,
  pastaId: string
): number {
  return lacos.filter((l) => l.pastaId === pastaId && !l.deletedAt).length;
}

export const NOME_LUGAR_FIXO: Record<Exclude<Lugar['tipo'], 'pasta'>, string> = {
  entrada: 'Entrada',
  hoje: 'Hoje',
  todos: 'Todos os laços',
  proximos: 'Próximos',
  desfeitos: 'Desfeitos',
  'sem-pasta': 'Sem pasta',
};

export function nomeLugar(lugar: Lugar, pastas: ReadonlyArray<{ id: string; nome: string }>): string {
  if (lugar.tipo === 'pasta') return pastas.find((p) => p.id === lugar.id)?.nome ?? 'Pasta';
  return NOME_LUGAR_FIXO[lugar.tipo];
}
