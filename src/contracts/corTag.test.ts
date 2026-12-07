import { describe, expect, it } from 'vitest';
import { corDaTag, estiloDaTag } from './corTag';
import { CORES_FITA } from './laco';

describe('corDaTag', () => {
  it('devolve sempre a mesma cor para o mesmo nome', () => {
    for (const nome of ['mercado', 'casa', 'trabalho', 'remédio', 'x']) {
      expect(corDaTag(nome)).toBe(corDaTag(nome));
    }
  });

  it('ignora caixa, acento e o # da frente', () => {
    expect(corDaTag('#Remédio')).toBe(corDaTag('remedio'));
    expect(corDaTag('  MERCADO ')).toBe(corDaTag('mercado'));
  });

  it('sai sempre numa fita da paleta', () => {
    const ids = CORES_FITA.map((c) => c.id);
    for (let i = 0; i < 200; i++) expect(ids).toContain(corDaTag(`tag${i}`));
  });

  it('espalha nomes diferentes por mais de uma fita', () => {
    const cores = new Set(['casa', 'mercado', 'trabalho', 'remedio', 'escola', 'banco', 'filhos', 'saude'].map(corDaTag));
    expect(cores.size).toBeGreaterThan(2);
  });

  it('distribui 200 nomes de forma equilibrada entre as 6 fitas', () => {
    const contagem = new Map<string, number>();
    for (let i = 0; i < 200; i++) {
      const cor = corDaTag(`tag${i}`);
      contagem.set(cor, (contagem.get(cor) ?? 0) + 1);
    }
    expect(contagem.size).toBe(6);
    for (const n of contagem.values()) expect(n).toBeGreaterThan(15);
  });

  it('monta o estilo com os tokens da fita', () => {
    const cor = corDaTag('mercado');
    expect(estiloDaTag('mercado')).toEqual({ backgroundColor: `var(--fita-${cor}-bg)`, color: `var(--fita-${cor}-no)`, borderColor: `var(--fita-${cor}-borda)` });
  });
});
