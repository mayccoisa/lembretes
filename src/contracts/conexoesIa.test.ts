import { describe, expect, it } from 'vitest';
import { conexaoDeDocumento, formatarDataConexao, ordenarConexoes, paraIso } from './conexoesIa';

describe('contrato das conexões de IA', () => {
  it('converte Timestamp do Firestore, Date e texto ISO', () => {
    const iso = '2026-12-08T09:30:00.000Z';
    expect(paraIso({ toDate: () => new Date(iso) })).toBe(iso);
    expect(paraIso(new Date(iso))).toBe(iso);
    expect(paraIso(iso)).toBe(iso);
    expect(paraIso('não é data')).toBeNull();
    expect(paraIso(null)).toBeNull();
  });

  it('conexão revogada fica de fora e nome vazio ganha rótulo', () => {
    expect(conexaoDeDocumento('a', { clienteNome: 'Claude', revogadaEm: new Date() })).toBeNull();
    expect(conexaoDeDocumento('b', { clienteNome: '  ', revogadaEm: null })?.clienteNome).toBe('IA sem nome');
  });

  it('ordena pelo uso mais recente', () => {
    const lista = ordenarConexoes([
      { id: 'velha', clienteNome: 'A', criadaEm: '2026-12-01T00:00:00.000Z', ultimoUsoEm: null },
      { id: 'nova', clienteNome: 'B', criadaEm: '2026-11-01T00:00:00.000Z', ultimoUsoEm: '2026-12-08T00:00:00.000Z' },
    ]);
    expect(lista.map((c) => c.id)).toEqual(['nova', 'velha']);
  });

  it('sem data mostra "sem registro"', () => {
    expect(formatarDataConexao(null)).toBe('sem registro');
    expect(formatarDataConexao('2026-12-08T12:00:00.000Z')).toMatch(/2026/);
  });
});
