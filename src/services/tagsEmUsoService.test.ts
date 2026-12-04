import { describe, expect, it } from 'vitest';
import { CHAVE_TAGS_EM_USO, gravarTagsEmUso, lerTagsEmUso } from './tagsEmUsoService';

function armazemFalso(inicial: Record<string, string> = {}) {
  const dados = new Map(Object.entries(inicial));
  return {
    getItem: (chave: string) => dados.get(chave) ?? null,
    setItem: (chave: string, valor: string) => void dados.set(chave, valor),
  };
}

describe('tags em uso guardadas para a captura', () => {
  it('sem cache devolve lista vazia', () => {
    expect(lerTagsEmUso(armazemFalso())).toEqual([]);
    expect(lerTagsEmUso(null)).toEqual([]);
  });

  it('grava da mais usada para a menos usada e lê de volta', () => {
    const armazem = armazemFalso();
    gravarTagsEmUso(
      [{ tags: ['casa'] }, { tags: ['mercado', 'casa'] }, { tags: ['mercado'] }, { tags: ['mercado', 'filmes'] }],
      armazem,
    );
    expect(lerTagsEmUso(armazem)).toEqual(['mercado', 'casa', 'filmes']);
  });

  it('cache estragado ou fora do formato não quebra e é normalizado', () => {
    expect(lerTagsEmUso(armazemFalso({ [CHAVE_TAGS_EM_USO]: '{quebrado' }))).toEqual([]);
    expect(lerTagsEmUso(armazemFalso({ [CHAVE_TAGS_EM_USO]: '{"a":1}' }))).toEqual([]);
    expect(lerTagsEmUso(armazemFalso({ [CHAVE_TAGS_EM_USO]: '["#Casa", "casa", 3, "", "Mercado"]' }))).toEqual([
      'casa',
      'mercado',
    ]);
  });

  it('falha ao gravar não propaga', () => {
    const cheio = { getItem: () => null, setItem: () => { throw new Error('cota'); } };
    expect(() => gravarTagsEmUso([{ tags: ['casa'] }], cheio)).not.toThrow();
  });
});
