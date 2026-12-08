import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const ponte = vi.hoisted(() => ({
  noApp: false,
  listar: vi.fn(),
  criar: vi.fn(),
  revogar: vi.fn(),
}));

vi.mock('./tauriBridge', () => ({
  emAmbienteTauri: () => ponte.noApp,
}));

vi.mock('./tauriBridgeConectarIa', () => ({
  tauriListarTokensMcp: ponte.listar,
  tauriCriarTokenMcp: ponte.criar,
  tauriRevogarTokenMcp: ponte.revogar,
}));

import { criarToken, disponivel, listarTokens, MENSAGEM_CONECTAR_IA_INDISPONIVEL, revogarToken } from './conectarIaService';

const TOKEN = { id: 't1', nome: 'Codex', token: 'lmb_x', criadoEm: '2026-12-07T10:00:00Z', ultimoUsoEm: null };

beforeEach(() => {
  ponte.listar.mockReset();
  ponte.criar.mockReset();
  ponte.revogar.mockReset();
});

afterEach(() => {
  ponte.noApp = false;
});

describe('conectarIaService fora do app (web e navegador)', () => {
  it('fica indisponível, lista vazio e não chama comando nativo', async () => {
    expect(disponivel()).toBe(false);
    await expect(listarTokens()).resolves.toEqual([]);
    await expect(criarToken('Codex')).rejects.toThrow(MENSAGEM_CONECTAR_IA_INDISPONIVEL);
    await expect(revogarToken('t1')).rejects.toThrow(MENSAGEM_CONECTAR_IA_INDISPONIVEL);
    expect(ponte.listar).not.toHaveBeenCalled();
    expect(ponte.criar).not.toHaveBeenCalled();
    expect(ponte.revogar).not.toHaveBeenCalled();
  });
});

describe('conectarIaService no app do PC', () => {
  beforeEach(() => {
    ponte.noApp = true;
  });

  it('repassa listar, criar e revogar aos comandos nativos', async () => {
    ponte.listar.mockResolvedValue([TOKEN]);
    ponte.criar.mockResolvedValue(TOKEN);
    ponte.revogar.mockResolvedValue(undefined);

    expect(disponivel()).toBe(true);
    await expect(listarTokens()).resolves.toEqual([TOKEN]);
    await expect(criarToken('Codex')).resolves.toEqual(TOKEN);
    await revogarToken('t1');
    expect(ponte.criar).toHaveBeenCalledWith('Codex');
    expect(ponte.revogar).toHaveBeenCalledWith('t1');
  });

  it('devolve o erro do comando nativo como veio', async () => {
    ponte.criar.mockRejectedValue(new Error('Já existe um token com esse nome.'));
    await expect(criarToken('codex')).rejects.toThrow('Já existe um token com esse nome.');
  });
});
