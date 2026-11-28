import { describe, expect, it } from 'vitest';
import { resumirSincronizacao, tempoDesde } from './statusSincronizacao';

const agora = Date.UTC(2026, 10, 28, 12, 0, 0);
const min = 60_000;

describe('tempo desde a última sincronização', () => {
  it('fala em linguagem humana', () => {
    expect(tempoDesde(agora - 20_000, agora)).toBe('agora');
    expect(tempoDesde(agora - 2 * min, agora)).toBe('há 2 min');
    expect(tempoDesde(agora - 3 * 60 * min, agora)).toBe('há 3 h');
    expect(tempoDesde(agora - 24 * 60 * min, agora)).toBe('há 1 dia');
    expect(tempoDesde(agora - 3 * 24 * 60 * min, agora)).toBe('há 3 dias');
    expect(tempoDesde(agora + 5_000, agora)).toBe('agora');
  });
});

describe('resumo da sincronização', () => {
  it('mostra quando sincronizou pela última vez', () => {
    const resumo = resumirSincronizacao({ fase: 'em-dia', ultimaEmDia: agora - 2 * min, online: true, agora });
    expect(resumo).toMatchObject({ curto: 'Sincronizado há 2 min', tom: 'neutro' });
  });

  it('separa trabalho em andamento de atenção', () => {
    expect(resumirSincronizacao({ fase: 'sincronizando', ultimaEmDia: null, online: true, agora }))
      .toMatchObject({ curto: 'Sincronizando', tom: 'andamento' });
    expect(resumirSincronizacao({ fase: 'erro', ultimaEmDia: null, online: true, agora }).tom).toBe('atencao');
  });

  it('sem conexão vence as fases de trabalho e garante que nada se perdeu', () => {
    const resumo = resumirSincronizacao({ fase: 'sincronizando', ultimaEmDia: agora - 5 * min, online: false, agora });
    expect(resumo.curto).toBe('Sem conexão');
    expect(resumo.detalhe).toBe('Sem conexão, tudo salvo neste computador. Última sincronização há 5 min.');
    expect(resumo.tom).toBe('atencao');
  });

  it('computador sem vínculo não finge estar sem conexão', () => {
    expect(resumirSincronizacao({ fase: 'desligada', ultimaEmDia: null, online: false, agora }).curto)
      .toBe('Sem sincronização');
  });
});
