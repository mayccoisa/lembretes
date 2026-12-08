import { describe, expect, it } from 'vitest';
import { MENSAGEM_ERRO_NOME_TOKEN, montarComandoClaudeCode, validarNomeToken } from './conectarIa';

describe('validarNomeToken', () => {
  const ativos = [{ nome: 'Codex' }, { nome: 'Integração' }];

  it('aceita nome novo e nome com espaços nas pontas', () => {
    expect(validarNomeToken('Claude Desktop', ativos)).toBeNull();
    expect(validarNomeToken('  Claude   Code ', ativos)).toBeNull();
  });

  it('recusa vazio e só espaços', () => {
    expect(validarNomeToken('', ativos)).toBe(MENSAGEM_ERRO_NOME_TOKEN.vazio);
    expect(validarNomeToken('    ', ativos)).toBe(MENSAGEM_ERRO_NOME_TOKEN.vazio);
  });

  it('aceita 40 caracteres e recusa 41', () => {
    expect(validarNomeToken('a'.repeat(40), [])).toBeNull();
    expect(validarNomeToken('a'.repeat(41), [])).toBe(MENSAGEM_ERRO_NOME_TOKEN.longo);
  });

  it('recusa repetido sem diferença de caixa nem de acento', () => {
    expect(validarNomeToken('codex', ativos)).toBe(MENSAGEM_ERRO_NOME_TOKEN.repetido);
    expect(validarNomeToken(' INTEGRACAO ', ativos)).toBe(MENSAGEM_ERRO_NOME_TOKEN.repetido);
  });
});

describe('montarComandoClaudeCode', () => {
  it('monta o comando com transporte http, escopo de usuário e o cabeçalho do token', () => {
    expect(montarComandoClaudeCode('http://127.0.0.1:49872/mcp', 'lmb_abc')).toBe(
      'claude mcp add --transport http --scope user lembretes http://127.0.0.1:49872/mcp --header "Authorization: Bearer lmb_abc"',
    );
  });
});
