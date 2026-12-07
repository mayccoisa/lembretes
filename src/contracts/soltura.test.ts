import { describe, expect, it } from 'vitest';
import { ALVO_SEM_PASTA, decidirSoltura } from './pastas';

describe('decidirSoltura', () => {
  it('sobre uma pasta move o laço para ela, mesmo sem ordem manual', () => {
    expect(decidirSoltura('p1', null, false)).toEqual({ acao: 'mover-pasta', pastaId: 'p1' });
    expect(decidirSoltura('p2', 'p1', true)).toEqual({ acao: 'mover-pasta', pastaId: 'p2' });
  });

  it('sobre "Sem pasta" tira o laço da pasta', () => {
    expect(decidirSoltura(ALVO_SEM_PASTA, 'p1', true)).toEqual({ acao: 'mover-pasta', pastaId: null });
  });

  it('na pasta em que o laço já está não faz nada', () => {
    expect(decidirSoltura('p1', 'p1', true)).toEqual({ acao: 'nada' });
    expect(decidirSoltura(ALVO_SEM_PASTA, null, true)).toEqual({ acao: 'nada' });
    expect(decidirSoltura(ALVO_SEM_PASTA, '', true)).toEqual({ acao: 'nada' });
  });

  it('fora da lateral reordena só quando a ordem é manual', () => {
    expect(decidirSoltura(null, 'p1', true)).toEqual({ acao: 'reordenar' });
    expect(decidirSoltura(undefined, 'p1', false)).toEqual({ acao: 'nada' });
  });
});
