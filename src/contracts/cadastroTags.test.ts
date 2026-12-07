import { describe, expect, it } from 'vitest';
import {
  iconeAoRenomear,
  iconesPorChave,
  listarTagsDaPagina,
  planejarRenomeCadastro,
  sugerirTagsComVazias,
  validarNovaTag,
  type TagCadastrada,
} from './cadastroTags';
import { buscarIconesTag, ICONES_TAG, normalizarIconeTag } from './iconesTag';

const T0 = '2026-12-07T10:00:00.000Z';
const T1 = '2026-12-07T11:00:00.000Z';

function tag(nome: string, icone: string | null = null, deletedAt: string | null = null): TagCadastrada {
  return { chave: nome.normalize('NFD').replace(/\p{M}/gu, ''), nome, icone, createdAt: T0, updatedAt: T0, deletedAt };
}

describe('listarTagsDaPagina', () => {
  it('une uso e cadastro: mais usada primeiro, vazias no fim e apagadas fora', () => {
    const lacos = [{ tags: ['casa', 'mercado'] }, { tags: ['mercado'] }];
    const cadastro = [tag('mercado', 'carrinho'), tag('viagem'), tag('antiga', null, T1), tag('academia', 'academia')];
    const lista = listarTagsDaPagina(lacos, cadastro);
    expect(lista.map((item) => [item.nome, item.total, item.icone])).toEqual([
      ['mercado', 2, 'carrinho'],
      ['casa', 1, null],
      ['academia', 0, 'academia'],
      ['viagem', 0, null],
    ]);
  });

  it('casa a tag do laço com o cadastro sem acento', () => {
    const lista = listarTagsDaPagina([{ tags: ['saúde'] }], [tag('saude', 'coracao')]);
    expect(lista).toEqual([{ chave: 'saude', nome: 'saúde', icone: 'coracao', total: 1 }]);
  });

  it('iconesPorChave ignora apagadas e sem ícone', () => {
    const mapa = iconesPorChave([tag('casa', 'casa'), tag('x'), tag('y', 'cama', T1)]);
    expect([...mapa.entries()]).toEqual([['casa', 'casa']]);
  });
});

describe('validarNovaTag', () => {
  it('recusa vazio e repetida sem acento', () => {
    expect(validarNovaTag('  #  ', [])).toBe('vazio');
    expect(validarNovaTag('Saúde', ['saude'])).toBe('repetida');
    expect(validarNovaTag('#Viagem', ['saude'])).toBeNull();
  });
});

describe('renome no cadastro', () => {
  it('fica com o ícone do destino e herda o da origem quando o destino não tem', () => {
    expect(iconeAoRenomear('cama', 'casa')).toBe('casa');
    expect(iconeAoRenomear('cama', null)).toBe('cama');
    expect(iconeAoRenomear(null, null)).toBeNull();
  });

  it('funde: apaga a origem e o destino guarda o próprio ícone', () => {
    const cadastro = planejarRenomeCadastro([tag('feira', 'sacola'), tag('mercado', 'carrinho')], 'feira', 'mercado', T1);
    const vivas = cadastro.filter((item) => !item.deletedAt);
    expect(vivas.map((item) => [item.nome, item.icone])).toEqual([['mercado', 'carrinho']]);
    expect(cadastro.find((item) => item.chave === 'feira')?.deletedAt).toBe(T1);
  });

  it('renomeia tag só de laço para nome novo sem cadastro, sem ícone', () => {
    const cadastro = planejarRenomeCadastro([], 'casa', 'Lar', T1);
    expect(cadastro).toEqual([{ chave: 'lar', nome: 'lar', icone: null, createdAt: T1, updatedAt: T1, deletedAt: null }]);
  });

  it('destino sem ícone herda o da origem', () => {
    const cadastro = planejarRenomeCadastro([tag('feira', 'sacola')], 'feira', 'compras', T1);
    expect(cadastro.filter((item) => !item.deletedAt).map((item) => item.icone)).toEqual(['sacola']);
  });
});

describe('sugerirTagsComVazias', () => {
  it('sugere as em uso antes das vazias do cadastro', () => {
    const sugestoes = sugerirTagsComVazias(['casa', 'carro'], [tag('cafe'), tag('casa', 'casa')], 'ca', []);
    expect(sugestoes).toEqual(['casa', 'carro', 'cafe']);
  });
});

describe('catálogo de ícones', () => {
  it('tem ids únicos e entre 35 e 40 ícones', () => {
    const ids = ICONES_TAG.map((icone) => icone.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBeGreaterThanOrEqual(35);
    expect(ids.length).toBeLessThanOrEqual(40);
  });

  it('busca por rótulo e sinônimo sem acento', () => {
    expect(buscarIconesTag('mercado').flatMap((g) => g.icones.map((x) => x.id))).toEqual(['carrinho']);
    expect(buscarIconesTag('farmacia').flatMap((g) => g.icones.map((x) => x.id))).toEqual(['remedio']);
    expect(buscarIconesTag('zzz')).toEqual([]);
    expect(buscarIconesTag('').length).toBe(5);
  });

  it('normaliza id desconhecido para sem ícone', () => {
    expect(normalizarIconeTag('casa')).toBe('casa');
    expect(normalizarIconeTag('inexistente')).toBeNull();
  });
});
