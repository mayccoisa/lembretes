/** Visões do mural que mostram um número ao lado do título. */
export type VisaoMural = 'entrada' | 'ativo' | 'agendado' | 'desfeito';

interface ListasDaVisao {
  ativosFixados: ReadonlyArray<unknown>;
  ativosOutros: ReadonlyArray<unknown>;
  agendados: ReadonlyArray<unknown>;
  desfeitos: ReadonlyArray<unknown>;
  entrada: ReadonlyArray<unknown>;
}

/**
 * Número ao lado do título: conta o que a visão mostra, com tag, pasta e busca já aplicadas.
 * Os contadores das abas seguem com o total sem filtro; o título acompanha a tela.
 */
export function contarVisao(visao: VisaoMural, listas: ListasDaVisao): number {
  if (visao === 'ativo') return listas.ativosFixados.length + listas.ativosOutros.length;
  if (visao === 'agendado') return listas.agendados.length;
  if (visao === 'desfeito') return listas.desfeitos.length;
  return listas.entrada.length;
}
