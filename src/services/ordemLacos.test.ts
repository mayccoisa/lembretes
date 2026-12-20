import { describe, expect, it } from 'vitest';
import type { Laco } from '../contracts/laco';
import { listarAgendadosRecorrentes, ordenarLacos } from './lacosService';
import {
  calcularMovimento,
  calcularMovimentoUmaPosicao,
  chaveTopoDoGrupo,
  planejarNormalizacaoOrdem,
} from './ordemLacos';

function laco(id: string, extra: Partial<Laco> = {}): Laco {
  return {
    id, titulo: id, modo: 'texto', texto: id, itens: [], corFita: 'carmim', imagemUrl: null, imagemNome: null,
    fixado: false, ordem: null, tags: [], lembrarEm: null, notificadoEm: null, recorrencia: null, intervaloRecorrencia: 1,
    ocultoAte: null, chaveExterna: null, canalOrigem: null, estado: 'ativo', desfeitoEm: null,
    createdAt: '2026-11-01T10:00:00.000Z', updatedAt: '2026-11-01T10:00:00.000Z', deletedAt: null, syncVersion: 1,
    ...extra,
  };
}

const ids = (lista: Laco[]) => lista.map((l) => l.id);

function aplicar(lacos: Laco[], mudanca: { id: string; ordem: string; fixado?: boolean }): Laco[] {
  return lacos.map((l) => (l.id === mudanca.id ? { ...l, ordem: mudanca.ordem, fixado: mudanca.fixado ?? l.fixado } : l));
}

describe('ordenarLacos nos três modos', () => {
  const base = [
    laco('a', { ordem: 'V', createdAt: '2026-11-03T00:00:00.000Z', updatedAt: '2026-11-30T00:00:00.000Z', lembrarEm: '2026-12-05T10:00:00.000Z' }),
    laco('b', { ordem: 'G', createdAt: '2026-11-01T00:00:00.000Z', lembrarEm: '2026-12-02T10:00:00.000Z' }),
    laco('c', { ordem: 'k', createdAt: '2026-11-02T00:00:00.000Z' }),
    laco('f', { ordem: 'z', fixado: true, createdAt: '2026-10-01T00:00:00.000Z' }),
    laco('d', { estado: 'desfeito', desfeitoEm: '2026-11-20T00:00:00.000Z' }),
  ];

  it('Minha ordem segue a chave, com fixados antes, e editar não reordena', () => {
    expect(ids(ordenarLacos(base, 'ativo', Date.now(), 'manual'))).toEqual(['f', 'b', 'a', 'c']);
  });

  it('Data de criação segue a data de criação', () => {
    expect(ids(ordenarLacos(base, 'ativo', Date.now(), 'recentes'))).toEqual(['f', 'a', 'c', 'b']);
  });

  it('Data de vencimento põe os sem data no fim', () => {
    expect(ids(ordenarLacos(base, 'ativo', Date.now(), 'data'))).toEqual(['f', 'b', 'a', 'c']);
  });

  it('laço sem chave aparece no topo do grupo, do mais novo para o mais antigo', () => {
    const lista = [
      ...base,
      laco('n1', { updatedAt: '2026-11-10T00:00:00.000Z' }),
      laco('n2', { updatedAt: '2026-11-12T00:00:00.000Z' }),
    ];
    expect(ids(ordenarLacos(lista, 'ativo', Date.now(), 'manual'))).toEqual(['f', 'n2', 'n1', 'b', 'a', 'c']);
  });

  it('desfeitos continuam pela data de conclusão em qualquer modo', () => {
    const desfeitos = [
      laco('x', { estado: 'desfeito', ordem: 'A', desfeitoEm: '2026-11-01T00:00:00.000Z' }),
      laco('y', { estado: 'desfeito', ordem: 'z', desfeitoEm: '2026-11-05T00:00:00.000Z' }),
    ];
    expect(ids(ordenarLacos(desfeitos, 'desfeito', Date.now(), 'manual'))).toEqual(['y', 'x']);
  });
});

describe('normalização única', () => {
  it('dá chave a quem não tem, na ordem que o usuário via', () => {
    const legado = [
      laco('velho', { updatedAt: '2026-11-01T00:00:00.000Z' }),
      laco('novo', { updatedAt: '2026-11-09T00:00:00.000Z' }),
      laco('pino', { fixado: true }),
      laco('feito', { estado: 'desfeito' }),
    ];
    const vistoAntes = ids(ordenarLacos(legado, 'ativo'));
    const plano = planejarNormalizacaoOrdem(legado);
    expect(plano.map((p) => p.id).sort()).toEqual(['novo', 'pino', 'velho']);
    let depois = legado;
    for (const p of plano) depois = aplicar(depois, p);
    expect(ids(ordenarLacos(depois, 'ativo'))).toEqual(vistoAntes);
    expect(planejarNormalizacaoOrdem(depois)).toEqual([]);
  });

  it('encaixa os sem chave acima dos que já têm', () => {
    const misto = [laco('a', { ordem: 'V' }), laco('b', { ordem: 'k' }), laco('novo')];
    let depois = misto;
    for (const p of planejarNormalizacaoOrdem(misto)) depois = aplicar(depois, p);
    expect(ids(ordenarLacos(depois, 'ativo'))).toEqual(['novo', 'a', 'b']);
  });
});

describe('regra de mover', () => {
  const lista = [
    laco('f1', { fixado: true, ordem: 'G' }),
    laco('f2', { fixado: true, ordem: 'V' }),
    laco('o1', { ordem: 'G' }),
    laco('o2', { ordem: 'V' }),
    laco('o3', { ordem: 'k' }),
  ];

  it('move dentro do grupo regravando só o cartão movido', () => {
    const m = calcularMovimento(lista, 'o3', false, 0)!;
    expect(m.fixado).toBe(false);
    expect(ids(ordenarLacos(aplicar(lista, m), 'ativo'))).toEqual(['f1', 'f2', 'o3', 'o1', 'o2']);
  });

  it('não move quando a posição é a mesma', () => {
    expect(calcularMovimento(lista, 'o2', false, 1)).toBeNull();
  });

  it('arrastar de Outros para Fixados fixa, e o contrário desafixa', () => {
    const fixa = calcularMovimento(lista, 'o2', true, 1)!;
    expect(fixa.fixado).toBe(true);
    expect(ids(ordenarLacos(aplicar(lista, fixa), 'ativo'))).toEqual(['f1', 'o2', 'f2', 'o1', 'o3']);
    const desfixa = calcularMovimento(lista, 'f1', false, 3)!;
    expect(desfixa.fixado).toBe(false);
    expect(ids(ordenarLacos(aplicar(lista, desfixa), 'ativo'))).toEqual(['f2', 'o1', 'o2', 'o3', 'f1']);
  });

  it('Alt+setas move uma posição e cruza a fronteira dos fixados', () => {
    const desce = calcularMovimentoUmaPosicao(lista, 'o1', 1)!;
    expect(desce).toMatchObject({ posicao: 4, total: 5, fixado: false });
    expect(ids(ordenarLacos(aplicar(lista, desce), 'ativo'))).toEqual(['f1', 'f2', 'o2', 'o1', 'o3']);

    const sobeEFixa = calcularMovimentoUmaPosicao(lista, 'o1', -1)!;
    expect(sobeEFixa).toMatchObject({ posicao: 3, fixado: true });
    expect(ids(ordenarLacos(aplicar(lista, sobeEFixa), 'ativo'))).toEqual(['f1', 'f2', 'o1', 'o2', 'o3']);

    const desceEDesfixa = calcularMovimentoUmaPosicao(lista, 'f2', 1)!;
    expect(desceEDesfixa).toMatchObject({ posicao: 2, fixado: false });
    expect(ids(ordenarLacos(aplicar(lista, desceEDesfixa), 'ativo'))).toEqual(['f1', 'f2', 'o1', 'o2', 'o3']);

    expect(calcularMovimentoUmaPosicao(lista, 'f1', -1)).toBeNull();
    expect(calcularMovimentoUmaPosicao(lista, 'o3', 1)).toBeNull();
  });

  it('cartão novo e cartão recém fixado vão para o topo do grupo', () => {
    expect(chaveTopoDoGrupo(lista, false) < 'G').toBe(true);
    expect(chaveTopoDoGrupo(lista, true, 'f1') < 'V').toBe(true);
  });
});

describe('Data de criação vale para Desfeitos, Entrada e agendados (O-9)', () => {
  const desfeitos = [
    laco('criado-antes', { estado: 'desfeito', createdAt: '2026-11-01T00:00:00.000Z', desfeitoEm: '2026-11-30T00:00:00.000Z' }),
    laco('criado-depois', { estado: 'desfeito', createdAt: '2026-11-10T00:00:00.000Z', desfeitoEm: '2026-11-15T00:00:00.000Z' }),
  ];
  const entrada = [
    laco('chegou-antes', { estado: 'entrada', createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-30T00:00:00.000Z' }),
    laco('chegou-depois', { estado: 'entrada', createdAt: '2026-11-10T00:00:00.000Z', updatedAt: '2026-11-15T00:00:00.000Z' }),
  ];

  it('no modo recentes, a mais nova criada vem primeiro', () => {
    expect(ids(ordenarLacos(desfeitos, 'desfeito', Date.now(), 'recentes'))).toEqual(['criado-depois', 'criado-antes']);
    expect(ids(ordenarLacos(entrada, 'entrada', Date.now(), 'recentes'))).toEqual(['chegou-depois', 'chegou-antes']);
  });

  it('nos outros modos, continuam pela conclusão ou pela última mudança', () => {
    for (const modo of ['manual', 'data'] as const) {
      expect(ids(ordenarLacos(desfeitos, 'desfeito', Date.now(), modo))).toEqual(['criado-antes', 'criado-depois']);
      expect(ids(ordenarLacos(entrada, 'entrada', Date.now(), modo))).toEqual(['chegou-antes', 'chegou-depois']);
    }
  });

  it('agendados seguem a próxima data, exceto em Data de criação', () => {
    const futuro = Date.now() + 86_400_000;
    const agendados = [
      laco('cedo', { ocultoAte: new Date(futuro).toISOString(), lembrarEm: new Date(futuro).toISOString(), createdAt: '2026-11-01T00:00:00.000Z' }),
      laco('tarde', { ocultoAte: new Date(futuro + 3_600_000).toISOString(), lembrarEm: new Date(futuro + 3_600_000).toISOString(), createdAt: '2026-11-10T00:00:00.000Z' }),
    ];
    expect(ids(listarAgendadosRecorrentes(agendados))).toEqual(['cedo', 'tarde']);
    expect(ids(listarAgendadosRecorrentes(agendados, Date.now(), 'recentes'))).toEqual(['tarde', 'cedo']);
  });
});
