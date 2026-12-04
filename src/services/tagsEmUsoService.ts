import { mesmaTag, normalizarTag, tagsEmUso } from '../contracts/tags';

/**
 * Tags em uso guardadas no navegador para a tela de captura do celular.
 * A fonte web grava a lista a cada mudança dos laços; a captura só lê, sem Firebase.
 */
export const CHAVE_TAGS_EM_USO = 'lembretes:tags-em-uso:v1';

const MAXIMO_GUARDADAS = 40;

type Armazem = Pick<Storage, 'getItem' | 'setItem'>;

function armazemPadrao(): Armazem | null {
  return typeof localStorage === 'undefined' ? null : localStorage;
}

/** Lê as tags guardadas, da mais usada para a menos usada. Sem cache, devolve vazio. */
export function lerTagsEmUso(armazem: Armazem | null = armazemPadrao()): string[] {
  try {
    const lista: unknown = JSON.parse(armazem?.getItem(CHAVE_TAGS_EM_USO) ?? '[]');
    if (!Array.isArray(lista)) return [];
    const saida: string[] = [];
    for (const bruta of lista) {
      const tag = typeof bruta === 'string' ? normalizarTag(bruta) : '';
      if (tag && !saida.some((existente) => mesmaTag(existente, tag))) saida.push(tag);
    }
    return saida;
  } catch {
    return [];
  }
}

/** Grava as tags em uso dos laços; falha de armazenamento não interrompe quem chamou. */
export function gravarTagsEmUso(
  lacos: ReadonlyArray<{ tags: ReadonlyArray<string> }>,
  armazem: Armazem | null = armazemPadrao(),
): void {
  try {
    armazem?.setItem(CHAVE_TAGS_EM_USO, JSON.stringify(tagsEmUso(lacos).slice(0, MAXIMO_GUARDADAS)));
  } catch {
    // Armazenamento cheio ou bloqueado: a captura mostra só "Nova tag".
  }
}
