import { describe, expect, it } from 'vitest';
import {
  lacoPassaFiltroPasta,
  pastaDoLacoNovo,
  normalizarNomePasta,
  normalizarPastaId,
  ordenarPastas,
  rotuloFiltroPasta,
  validarNomePasta,
} from './pastas';

const base = { createdAt: '2026-12-04T00:00:00.000Z', updatedAt: '2026-12-04T00:00:00.000Z' };

describe('contrato de pastas', () => {
  it('normaliza espaços e corta em 40 caracteres', () => {
    expect(normalizarNomePasta('  Casa   e   jardim ')).toBe('Casa e jardim');
    expect(normalizarNomePasta(42)).toBe('');
  });

  it('recusa nome vazio, longo e repetido ignorando caixa e acento', () => {
    const existentes = [{ id: 'a', nome: 'Saúde', deletedAt: null }];
    expect(validarNomePasta('   ', existentes)).toEqual({ ok: false, erro: 'vazio' });
    expect(validarNomePasta('x'.repeat(41), existentes)).toEqual({ ok: false, erro: 'longo' });
    expect(validarNomePasta('SAUDE', existentes)).toEqual({ ok: false, erro: 'repetido' });
    expect(validarNomePasta('saúde', existentes, 'a')).toEqual({ ok: true, nome: 'saúde' });
  });

  it('deixa reusar o nome de pasta apagada', () => {
    expect(validarNomePasta('Obra', [{ id: 'b', nome: 'obra', deletedAt: base.createdAt }]).ok).toBe(true);
  });

  it('ordena por ordem manual e depois pelo nome sem acento, sem as apagadas', () => {
    const lista = ordenarPastas([
      { ...base, id: '1', nome: 'Zebra' },
      { ...base, id: '2', nome: 'Água' },
      { ...base, id: '3', nome: 'Meio', ordem: 'a0' },
      { ...base, id: '4', nome: 'Apagada', deletedAt: base.createdAt },
    ]);
    expect(lista.map((pasta) => pasta.id)).toEqual(['3', '2', '1']);
  });

  it('filtra por todas, sem pasta e pasta, tratando pasta sumida como sem pasta', () => {
    const vivos = new Set(['p1']);
    expect(lacoPassaFiltroPasta({ pastaId: 'p1' }, { tipo: 'todas' }, vivos)).toBe(true);
    expect(lacoPassaFiltroPasta({ pastaId: null }, { tipo: 'sem-pasta' }, vivos)).toBe(true);
    expect(lacoPassaFiltroPasta({ pastaId: 'sumida' }, { tipo: 'sem-pasta' }, vivos)).toBe(true);
    expect(lacoPassaFiltroPasta({ pastaId: 'p1' }, { tipo: 'pasta', id: 'p1' }, vivos)).toBe(true);
    expect(lacoPassaFiltroPasta({ pastaId: null }, { tipo: 'pasta', id: 'p1' }, vivos)).toBe(false);
  });

  it('normaliza pastaId e monta o rótulo do filtro', () => {
    expect(normalizarPastaId('')).toBeNull();
    expect(normalizarPastaId(undefined)).toBeNull();
    expect(normalizarPastaId(' p1 ')).toBe('p1');
    expect(rotuloFiltroPasta({ tipo: 'pasta', id: 'p1' }, [{ id: 'p1', nome: 'Casa' }])).toBe('Casa');
    expect(rotuloFiltroPasta({ tipo: 'todas' }, [])).toBe('Todos os laços');
  });
});

describe('pastaDoLacoNovo', () => {
  const vivas = new Set(['p1']);
  it('laço criado com uma pasta selecionada nasce nela', () => {
    expect(pastaDoLacoNovo({ tipo: 'pasta', id: 'p1' }, vivas)).toBe('p1');
  });
  it('em Todas ou em Sem pasta nasce sem pasta', () => {
    expect(pastaDoLacoNovo({ tipo: 'todas' }, vivas)).toBeNull();
    expect(pastaDoLacoNovo({ tipo: 'sem-pasta' }, vivas)).toBeNull();
  });
  it('pasta que não existe mais não recebe laço novo', () => {
    expect(pastaDoLacoNovo({ tipo: 'pasta', id: 'apagada' }, vivas)).toBeNull();
  });
});
