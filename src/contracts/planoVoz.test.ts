import { describe, expect, it } from 'vitest';
import { calcularCota, fraseCota, LIMITE_GRATUITO_MES, MENSAGEM_COTA_ESGOTADA, mesReferencia, planoDe } from './planoVoz';

describe('planoVoz', () => {
  it('calcula o mês em UTC, com zero à esquerda', () => {
    expect(mesReferencia(new Date('2026-03-05T12:00:00Z'))).toBe('2026-03');
    expect(mesReferencia(new Date('2026-12-31T23:59:59Z'))).toBe('2026-12');
    // 31/01 às 22h em Brasília já é fevereiro em UTC.
    expect(mesReferencia(new Date('2026-02-01T01:00:00Z'))).toBe('2026-02');
  });

  it('trata plano ausente ou estranho como gratuito', () => {
    expect(planoDe(undefined)).toBe('gratuito');
    expect(planoDe('premium')).toBe('gratuito');
    expect(planoDe('ilimitado')).toBe('ilimitado');
  });

  it('gratuito conta até o limite e esgota em 10', () => {
    expect(LIMITE_GRATUITO_MES).toBe(10);
    expect(calcularCota('gratuito', 0)).toEqual({ plano: 'gratuito', usadas: 0, limite: 10, restantes: 10, esgotada: false });
    expect(calcularCota('gratuito', 9)).toMatchObject({ restantes: 1, esgotada: false });
    expect(calcularCota('gratuito', 10)).toMatchObject({ restantes: 0, esgotada: true });
    expect(calcularCota('gratuito', 14)).toMatchObject({ restantes: 0, esgotada: true });
    expect(calcularCota('gratuito', Number.NaN)).toMatchObject({ usadas: 0, restantes: 10 });
  });

  it('ilimitado não tem limite nem esgota', () => {
    expect(calcularCota('ilimitado', 50)).toEqual({ plano: 'ilimitado', usadas: 50, limite: null, restantes: null, esgotada: false });
  });

  it('frase da cota', () => {
    expect(fraseCota(calcularCota('gratuito', 7))).toBe('7 de 10 gravações este mês');
    expect(fraseCota(calcularCota('gratuito', 10))).toBe(MENSAGEM_COTA_ESGOTADA);
    expect(fraseCota(calcularCota('ilimitado', 3))).toBeNull();
  });
});
