import { describe, expect, it } from 'vitest';
import { normalizarAparencia, pilulaDaBarrinha, tamanhoJanelaAtalho } from './pilulaBarrinha';

describe('pilulaDaBarrinha', () => {
  it('mostra o número de hoje com o total por extenso', () => {
    const p = pilulaDaBarrinha(3, 0);
    expect(p).toMatchObject({ tom: 'hoje', numero: 3, texto: 'hoje', totalSoNumero: false, textoTotal: 'no total' });
  });
  it('atrasado substitui o hoje e o total vira só número', () => {
    const p = pilulaDaBarrinha(3, 2);
    expect(p).toMatchObject({ tom: 'atrasados', numero: 2, texto: 'atrasados', totalSoNumero: true });
  });
  it('um atrasado fica no singular', () => {
    expect(pilulaDaBarrinha(0, 1).texto).toBe('atrasado');
  });
  it('sem nada do dia diz nada hoje, sem número', () => {
    expect(pilulaDaBarrinha(0, 0)).toMatchObject({ tom: 'nada', numero: null, texto: 'nada hoje' });
  });
  it('valor negativo ou inválido conta como zero', () => {
    expect(pilulaDaBarrinha(-1, Number.NaN).tom).toBe('nada');
  });
});

describe('aparência do atalho', () => {
  it('padrão é a barrinha', () => {
    expect(normalizarAparencia(undefined)).toBe('barrinha');
    expect(normalizarAparencia('circulo')).toBe('circulo');
  });
  it('tamanho da janela por aparência', () => {
    expect(tamanhoJanelaAtalho('barrinha')).toEqual({ largura: 212, altura: 48 });
    expect(tamanhoJanelaAtalho('circulo')).toEqual({ largura: 52, altura: 52 });
  });
});
