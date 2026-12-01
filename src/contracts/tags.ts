import { mesmaTag, normalizarTag, semAcento } from './tagBase';

export { mesmaTag, normalizarTag, semAcento };

/** Máximo de tags num cartão (T-1). */
export const MAXIMO_TAGS = 5;

/** Normaliza, descarta vazias e repetidas (sem acento e sem caixa) e corta em 5. */
export function normalizarListaTags(brutas: ReadonlyArray<unknown> | null | undefined): string[] {
  const saida: string[] = [];
  if (!Array.isArray(brutas)) return saida;
  for (const bruta of brutas) {
    if (typeof bruta !== 'string') continue;
    const tag = normalizarTag(bruta);
    if (!tag || saida.some((existente) => mesmaTag(existente, tag))) continue;
    saida.push(tag);
    if (saida.length >= MAXIMO_TAGS) break;
  }
  return saida;
}

/** Lê `tags_json` do SQLite ou um campo vindo de documento antigo sem quebrar. */
export function lerTagsJson(json: string | null | undefined): string[] {
  if (!json) return [];
  try {
    return normalizarListaTags(JSON.parse(json));
  } catch {
    return [];
  }
}

// `#` precedido de início ou espaço, seguido de letra (número puro como "#1" não vira tag).
const HASHTAG = /(^|[\s(])#([\p{L}_][\p{L}\p{N}_-]*|\p{N}+[\p{L}_][\p{L}\p{N}_-]*)/gu;
const URL = /\b(?:https?:\/\/|www\.)\S+/giu;

export interface ResultadoExtracao {
  texto: string;
  tags: string[];
}

function limparEspacos(texto: string): string {
  return texto
    .split('\n')
    .map((linha) => linha.replace(/[ \t]{2,}/g, ' ').replace(/[ \t]+$/g, '').replace(/^[ \t]+/, ''))
    .join('\n')
    .trim();
}

/**
 * Tira as hashtags de um texto e devolve o texto limpo e as tags achadas.
 * Hashtag dentro de URL (`site.com/#ancora`) fica intacta, e `#1` não é tag.
 */
export function extrairHashtags(texto: string): ResultadoExtracao {
  if (!texto.includes('#')) return { texto, tags: [] };
  const urls: string[] = [];
  const protegido = texto.replace(URL, (url) => {
    urls.push(url);
    return `\u0000${urls.length - 1}\u0000`;
  });
  const achadas: string[] = [];
  const semTags = protegido.replace(HASHTAG, (_inteiro, antes: string, tag: string) => {
    achadas.push(tag);
    return antes;
  });
  if (achadas.length === 0) return { texto, tags: [] };
  const restaurado = semTags.replace(/\u0000(\d+)\u0000/g, (_m, indice: string) => urls[Number(indice)] ?? '');
  return { texto: limparEspacos(restaurado), tags: normalizarListaTags(achadas) };
}

/** Extrai as hashtags de título e texto e soma às tags que o laço já tem (máximo 5 no total). */
export function extrairTagsDoLaco(entrada: {
  titulo: string;
  texto: string;
  tags?: ReadonlyArray<string>;
}): { titulo: string; texto: string; tags: string[] } {
  const titulo = extrairHashtags(entrada.titulo);
  const texto = extrairHashtags(entrada.texto);
  return {
    titulo: titulo.texto,
    texto: texto.texto,
    tags: normalizarListaTags([...(entrada.tags ?? []), ...titulo.tags, ...texto.tags]),
  };
}

export function temTag(tags: ReadonlyArray<string>, tag: string): boolean {
  return tags.some((existente) => mesmaTag(existente, tag));
}

/** Tags em uso, sem repetir, da mais usada para a menos usada e depois em ordem alfabética. */
export function tagsEmUso(lacos: ReadonlyArray<{ tags: ReadonlyArray<string> }>): string[] {
  const contagem = new Map<string, { tag: string; total: number }>();
  for (const laco of lacos) {
    for (const tag of laco.tags) {
      const chave = semAcento(tag);
      const atual = contagem.get(chave);
      if (atual) atual.total += 1;
      else contagem.set(chave, { tag, total: 1 });
    }
  }
  return [...contagem.values()]
    .sort((a, b) => b.total - a.total || a.tag.localeCompare(b.tag, 'pt-BR'))
    .map((item) => item.tag);
}

/** Troca `de` por `para` numa lista; se `para` já está nela, funde sem repetir. */
export function renomearTagNaLista(tags: ReadonlyArray<string>, de: string, para: string): string[] {
  const destino = normalizarTag(para);
  if (!destino) return [...tags];
  return normalizarListaTags(tags.map((tag) => (mesmaTag(tag, de) ? destino : tag)));
}

export function removerTagDaLista(tags: ReadonlyArray<string>, tag: string): string[] {
  return tags.filter((existente) => !mesmaTag(existente, tag));
}

/** Sugestões para o campo de tag: tags existentes que começam com o termo (ou o contêm), fora as já escolhidas. */
export function sugerirTags(
  existentes: ReadonlyArray<string>,
  termo: string,
  escolhidas: ReadonlyArray<string>,
  limite = 6
): string[] {
  const alvo = semAcento(normalizarTag(termo));
  const livres = existentes.filter((tag) => !temTag(escolhidas, tag));
  if (!alvo) return livres.slice(0, limite);
  const comeca = livres.filter((tag) => semAcento(tag).startsWith(alvo));
  const contem = livres.filter((tag) => !semAcento(tag).startsWith(alvo) && semAcento(tag).includes(alvo));
  return [...comeca, ...contem].slice(0, limite);
}

/** Laços com a tag; tag nula ou vazia devolve a lista como veio. */
export function filtrarPorTag<T extends { tags: ReadonlyArray<string> }>(lacos: T[], tag: string | null): T[] {
  if (!tag || !normalizarTag(tag)) return lacos;
  return lacos.filter((laco) => temTag(laco.tags, tag));
}

export interface MudancaTags {
  id: string;
  tags: string[];
}

/** O que muda em cada laço ao renomear `de` para `para` (funde se `para` já existe no laço). */
export function planejarRenomeTag(
  lacos: ReadonlyArray<{ id: string; tags: ReadonlyArray<string> }>,
  de: string,
  para: string
): MudancaTags[] {
  if (!normalizarTag(para)) return [];
  return lacos
    .filter((laco) => temTag(laco.tags, de))
    .map((laco) => ({ id: laco.id, tags: renomearTagNaLista(laco.tags, de, para) }))
    .filter((mudanca, i, todas) => {
      const original = lacos.find((laco) => laco.id === todas[i].id);
      return !original || original.tags.join('\u0001') !== mudanca.tags.join('\u0001');
    });
}

/** O que muda em cada laço ao apagar a tag de todos. */
export function planejarRemocaoTag(
  lacos: ReadonlyArray<{ id: string; tags: ReadonlyArray<string> }>,
  tag: string
): MudancaTags[] {
  return lacos
    .filter((laco) => temTag(laco.tags, tag))
    .map((laco) => ({ id: laco.id, tags: removerTagDaLista(laco.tags, tag) }));
}
