import { describe, expect, it } from 'vitest';
import type { Laco } from './laco';
import { deRemoto, deveEnviar, paraRemoto } from './remoto';

function laco(mudancas: Partial<Laco> = {}): Laco {
  return {
    id: '00000000-0000-4000-8000-000000000001', titulo: 'Comprar pão', modo: 'texto', texto: '', itens: [],
    corFita: 'ambar', imagemUrl: null, imagemNome: null, fixado: false, lembrarEm: null, notificadoEm: null,
    recorrencia: null, intervaloRecorrencia: 1, ocultoAte: null, chaveExterna: null, canalOrigem: null,
    estado: 'ativo', desfeitoEm: null, createdAt: '2026-12-07T10:00:00.000Z', updatedAt: '2026-12-07T10:00:00.000Z',
    deletedAt: null, syncVersion: 1, ordem: null, tags: [], pastaId: null, ...mudancas,
  };
}

describe('contrato do laço na conta', () => {
  it('Entrada vai como ativo + entrada: true e volta como estado entrada', () => {
    const remoto = paraRemoto(laco({ estado: 'entrada' }), null);
    expect(remoto.estado).toBe('ativo');
    expect(remoto.entrada).toBe(true);
    expect(deRemoto(remoto).estado).toBe('entrada');
  });

  it('laço ativo comum não leva a marca de Entrada e volta ativo', () => {
    const remoto = paraRemoto(laco(), null);
    expect(remoto.entrada).toBeUndefined();
    expect(deRemoto(remoto).estado).toBe('ativo');
  });

  it('a pasta nunca vai para o documento do laço', () => {
    expect(Object.keys(paraRemoto(laco({ pastaId: 'p-casa' }), null))).not.toContain('pastaId');
  });

  it('mesmo updatedAt: vence o syncVersion maior', () => {
    const remoto = paraRemoto(laco({ syncVersion: 3 }), null);
    expect(deveEnviar(laco({ syncVersion: 4 }), remoto)).toBe(true);
    expect(deveEnviar(laco({ syncVersion: 3 }), remoto)).toBe(false);
    expect(deveEnviar(laco({ syncVersion: 2 }), remoto)).toBe(false);
  });

  it('updatedAt mais novo vence mesmo com syncVersion menor', () => {
    const remoto = paraRemoto(laco({ syncVersion: 9 }), null);
    expect(deveEnviar(laco({ syncVersion: 1, updatedAt: '2026-12-07T10:00:01.000Z' }), remoto)).toBe(true);
  });
});
