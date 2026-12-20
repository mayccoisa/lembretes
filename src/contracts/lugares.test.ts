import { describe, expect, it } from 'vitest';
import {
  chaveLugar,
  contarLacosDaPasta,
  filtroPastaDoLugar,
  lugarAtual,
  modoOrdemDoLugar,
  nomeLugar,
  secoesDaPasta,
  separarHoje,
} from './lugares';

describe('lugares isolados (LI-1)', () => {
  it('pasta escolhida manda sobre a visão: nunca soma Hoje com pasta', () => {
    expect(lugarAtual('ativo', true, { tipo: 'pasta', id: 'p1' })).toEqual({ tipo: 'pasta', id: 'p1' });
    expect(lugarAtual('entrada', false, { tipo: 'sem-pasta' })).toEqual({ tipo: 'sem-pasta' });
  });

  it('sem pasta, cada visão vira um lugar', () => {
    const todas = { tipo: 'todas' } as const;
    expect(lugarAtual('ativo', true, todas)).toEqual({ tipo: 'hoje' });
    expect(lugarAtual('ativo', false, todas)).toEqual({ tipo: 'todos' });
    expect(lugarAtual('entrada', false, todas)).toEqual({ tipo: 'entrada' });
    expect(lugarAtual('agendado', false, todas)).toEqual({ tipo: 'proximos' });
    expect(lugarAtual('desfeito', false, todas)).toEqual({ tipo: 'desfeitos' });
  });

  it('só lugar de pasta filtra por pasta', () => {
    expect(filtroPastaDoLugar({ tipo: 'hoje' })).toEqual({ tipo: 'todas' });
    expect(filtroPastaDoLugar({ tipo: 'pasta', id: 'p1' })).toEqual({ tipo: 'pasta', id: 'p1' });
  });

  it('nome do lugar usa o nome da pasta', () => {
    expect(nomeLugar({ tipo: 'pasta', id: 'p1' }, [{ id: 'p1', nome: 'Orbitals' }])).toBe('Orbitals');
    expect(nomeLugar({ tipo: 'todos' }, [])).toBe('Todos os laços');
  });
});

describe('ordem por lugar (LI-4)', () => {
  it('usa a escolha guardada do lugar', () => {
    expect(modoOrdemDoLugar({ tipo: 'pasta', id: 'p1' }, { 'pasta:p1': 'recentes' }, 'manual', 'data')).toBe('recentes');
  });

  it('sem escolha, Hoje começa em vencimento e os demais na global', () => {
    expect(modoOrdemDoLugar({ tipo: 'hoje' }, {}, 'manual', 'data')).toBe('data');
    expect(modoOrdemDoLugar({ tipo: 'todos' }, undefined, 'recentes', 'data')).toBe('recentes');
  });

  it('chave distingue cada pasta', () => {
    expect(chaveLugar({ tipo: 'pasta', id: 'a' })).not.toBe(chaveLugar({ tipo: 'pasta', id: 'b' }));
  });
});

describe('Hoje com atrasados (LI-5)', () => {
  it('separa atrasados no topo mantendo a ordem recebida', () => {
    const lista = [{ id: 1, atrasado: false }, { id: 2, atrasado: true }, { id: 3, atrasado: true }];
    const { atrasados, hoje } = separarHoje(lista, (l) => l.atrasado);
    expect(atrasados.map((l) => l.id)).toEqual([2, 3]);
    expect(hoje.map((l) => l.id)).toEqual([1]);
  });
});

describe('pasta em seções (LI-2)', () => {
  it('ordem fixa, Desfeitos por último e seção vazia some', () => {
    const secoes = secoesDaPasta({ entrada: [], fixados: ['f'], ativos: ['a'], proximos: [], desfeitos: ['d'] });
    expect(secoes.map((s) => s.id)).toEqual(['fixados', 'ativos', 'desfeitos']);
    expect(secoes[0].rotulo).toBe('Fixados');
  });

  it('contador da pasta conta tudo o que ela mostra, sem excluídos', () => {
    const lacos = [
      { pastaId: 'p', deletedAt: null },
      { pastaId: 'p', deletedAt: '2026-12-01' },
      { pastaId: 'q', deletedAt: null },
      { pastaId: 'p', deletedAt: null },
    ];
    expect(contarLacosDaPasta(lacos, 'p')).toBe(2);
  });
});
