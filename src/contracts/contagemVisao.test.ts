import { describe, expect, it } from 'vitest';
import { contarVisao } from './contagemVisao';

const listas = {
  ativosFixados: [1],
  ativosOutros: [1, 2],
  agendados: [1, 2, 3, 4],
  desfeitos: [1, 2],
  entrada: [1],
};

describe('contarVisao · número ao lado do título', () => {
  it('conta só o que a visão mostra, já com tag, pasta e busca aplicadas', () => {
    expect(contarVisao('ativo', listas)).toBe(3);
    expect(contarVisao('desfeito', listas)).toBe(2);
    expect(contarVisao('agendado', listas)).toBe(4);
    expect(contarVisao('entrada', listas)).toBe(1);
  });
});
