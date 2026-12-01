/** Normalizacao de tag compartilhada pelo filtro do mural e pela interpretacao da fala. Fica fora do interpretarVoz para que ele carregue sob demanda. */

export const TAMANHO_MAXIMO_TAG = 24;

export function semAcento(valor: string): string {
  return valor.normalize('NFD').replace(/\p{M}/gu, '');
}

/** Minusculas, sem espacos nem simbolos, ate 24 caracteres. Mantem o acento para exibir. */
export function normalizarTag(bruta: string): string {
  return bruta
    .trim()
    .replace(/^#+/, '')
    .toLocaleLowerCase('pt-BR')
    .replace(/[^\p{L}\p{N}_-]/gu, '')
    .slice(0, TAMANHO_MAXIMO_TAG);
}

/** Compara duas tags sem acento e sem diferenca de caixa. */
export function mesmaTag(a: string, b: string): boolean {
  return semAcento(normalizarTag(a)) === semAcento(normalizarTag(b));
}
