import { describe, expect, it } from 'vitest';
import { chaveOrdemValida, compararOrdem, gerarChaveEntre, gerarChavesEspacadas } from './ordem';

describe('índice fracionário da ordem manual', () => {
  it('gera chave entre duas vizinhas, antes da primeira e depois da última', () => {
    const meio = gerarChaveEntre(null, null);
    const antes = gerarChaveEntre(null, meio);
    const depois = gerarChaveEntre(meio, null);
    const entre = gerarChaveEntre(antes, meio);
    expect(compararOrdem(antes, entre)).toBe(-1);
    expect(compararOrdem(entre, meio)).toBe(-1);
    expect(compararOrdem(meio, depois)).toBe(-1);
    for (const c of [meio, antes, depois, entre]) expect(chaveOrdemValida(c)).toBe(true);
  });

  it('aguenta muitas inserções seguidas no topo, no fim e no mesmo vão', () => {
    let topo = gerarChaveEntre(null, null);
    let fim = topo;
    const a = topo;
    let b = gerarChaveEntre(topo, null);
    for (let i = 0; i < 200; i += 1) {
      const novoTopo = gerarChaveEntre(null, topo);
      expect(novoTopo < topo).toBe(true);
      topo = novoTopo;
      const novoFim = gerarChaveEntre(fim, null);
      expect(novoFim > fim).toBe(true);
      fim = novoFim;
      const meio = gerarChaveEntre(a, b);
      expect(a < meio && meio < b).toBe(true);
      b = meio;
    }
    expect(topo.length).toBeLessThan(60);
  });

  it('recusa chaves fora de ordem ou inválidas', () => {
    expect(() => gerarChaveEntre('V', 'A')).toThrow();
    expect(() => gerarChaveEntre('V', 'V')).toThrow();
    expect(() => gerarChaveEntre('A0', null)).toThrow();
    expect(() => gerarChaveEntre('a_b', null)).toThrow();
  });

  it('gera chaves espaçadas crescentes e válidas para a normalização', () => {
    for (const n of [1, 5, 61, 62, 500]) {
      const chaves = gerarChavesEspacadas(n);
      expect(chaves).toHaveLength(n);
      for (let i = 1; i < chaves.length; i += 1) expect(chaves[i - 1] < chaves[i]).toBe(true);
      expect(chaves.every(chaveOrdemValida)).toBe(true);
    }
    expect(gerarChavesEspacadas(0)).toEqual([]);
  });
});
