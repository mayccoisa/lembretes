import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EstadoServidorMcp, TokenMcp } from '../../contracts/conectarIa';

const servico = vi.hoisted(() => ({
  noApp: true,
  tokens: [] as TokenMcp[],
  estado: { tipo: 'desligado' } as EstadoServidorMcp,
  listarTokens: vi.fn(),
  estadoServidor: vi.fn(),
  criarToken: vi.fn(),
  revogarToken: vi.fn(),
  copiarTexto: vi.fn(),
  conectarCliente: vi.fn(),
  previaConexao: vi.fn(),
}));

vi.mock('../../services/conectarIaService', () => ({
  MENSAGEM_CONECTAR_IA_INDISPONIVEL: 'A conexão com IA se faz no app do PC.',
  disponivel: () => servico.noApp,
  listarTokens: servico.listarTokens,
  estadoServidor: servico.estadoServidor,
  criarToken: servico.criarToken,
  revogarToken: servico.revogarToken,
  copiarTexto: servico.copiarTexto,
  conectarCliente: servico.conectarCliente,
  previaConexao: servico.previaConexao,
}));

import ModalConectarIa from './ModalConectarIa';

const ENDERECO = 'http://127.0.0.1:49872/mcp';
const token = (id: string, nome: string, ultimoUsoEm: string | null = null): TokenMcp => ({
  id,
  nome,
  token: `lmb_8f2kAAAAAAAAAAAAAAAAAAAAAA${id}Qz`,
  criadoEm: '2026-12-07T10:00:00Z',
  ultimoUsoEm,
});

describe('Modal Conectar IA', () => {
  let raiz: Root;
  let area: HTMLDivElement;
  const aoFechar = vi.fn();

  const texto = () => area.textContent ?? '';
  const botao = (rotulo: string) =>
    Array.from(area.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.getAttribute('aria-label') === rotulo || b.textContent?.trim() === rotulo
    )!;
  const clicar = async (alvo: HTMLElement) => {
    await act(async () => {
      alvo.click();
    });
  };
  const digitar = async (campo: HTMLInputElement, valor: string) => {
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(campo, valor);
      campo.dispatchEvent(new Event('input', { bubbles: true }));
    });
  };
  const abrir = async () => {
    await act(async () => {
      raiz.render(<ModalConectarIa aoFechar={aoFechar} />);
    });
  };

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    servico.noApp = true;
    servico.tokens = [];
    servico.estado = { tipo: 'desligado' };
    servico.listarTokens.mockReset().mockImplementation(async () => [...servico.tokens]);
    servico.estadoServidor.mockReset().mockImplementation(async () => servico.estado);
    servico.criarToken.mockReset().mockImplementation(async (nome: string) => {
      const novo = token(`t${servico.tokens.length + 1}`, nome);
      servico.tokens = [novo, ...servico.tokens];
      servico.estado = { tipo: 'ligado', porta: 49872, endereco: ENDERECO };
      return novo;
    });
    servico.revogarToken.mockReset().mockImplementation(async (id: string) => {
      servico.tokens = servico.tokens.filter((t) => t.id !== id);
      if (servico.tokens.length === 0) servico.estado = { tipo: 'desligado' };
    });
    servico.copiarTexto.mockReset().mockResolvedValue(undefined);
    servico.conectarCliente.mockReset().mockResolvedValue({ caminho: 'C:/tmp/Claude/claude_desktop_config.json', backup: 'C:/tmp/Claude/claude_desktop_config.json.bak', mensagem: 'Claude Desktop conectado. Feche e abra o Claude Desktop para ele ver o Lembretes.' });
    servico.previaConexao.mockReset().mockResolvedValue({ caminho: 'C:/tmp/Claude/claude_desktop_config.json', existe: true, trecho: '{ "mcpServers": {} }' });
    aoFechar.mockClear();
    area = document.createElement('div');
    document.body.append(area);
    raiz = createRoot(area);
  });

  afterEach(() => {
    act(() => raiz.unmount());
    area.remove();
    vi.unstubAllGlobals();
  });

  it('sem token mostra o servidor desligado e o convite para criar o primeiro', async () => {
    await abrir();
    expect(texto()).toContain('Desligado: crie um token ou conecte uma ferramenta');
    expect(texto()).toContain('Nenhum token ainda');
  });

  it('cria um token pelo nome sugerido e o servidor passa a ligado', async () => {
    await abrir();
    await clicar(botao('Novo token'));
    await clicar(botao('Claude Desktop'));
    await clicar(botao('Criar token'));
    expect(servico.criarToken).toHaveBeenCalledWith('Claude Desktop');
    expect(texto()).toContain('Servidor ligado em 127.0.0.1:49872');
    expect(texto()).toContain('lmb_8f2k••••Qz');
    expect(texto()).toContain('nunca usado');
  });

  it('não cria token com nome repetido e diz por quê ao lado do campo', async () => {
    servico.tokens = [token('t1', 'Codex')];
    await abrir();
    await clicar(botao('Novo token'));
    await digitar(area.querySelector('input')!, ' codex ');
    await clicar(botao('Criar token'));
    expect(servico.criarToken).not.toHaveBeenCalled();
    expect(area.querySelector('[role="alert"]')?.textContent).toBe('Já existe um token com esse nome.');
  });

  it('copia o token em claro, não o mascarado', async () => {
    servico.tokens = [token('t1', 'Codex', new Date(Date.now() - 5 * 60_000).toISOString())];
    await abrir();
    expect(texto()).toContain('usado há 5 min');
    await clicar(botao('Copiar token Codex'));
    expect(servico.copiarTexto).toHaveBeenCalledWith(servico.tokens[0].token);
    expect(texto()).toContain('Token Codex copiado.');
  });

  it('revogar pede confirmação, Cancelar não revoga e Revogar tira o token da lista', async () => {
    servico.tokens = [token('t1', 'Codex')];
    servico.estado = { tipo: 'ligado', porta: 49872, endereco: ENDERECO };
    await abrir();
    await clicar(botao('Revogar token Codex'));
    expect(texto()).toContain('A ferramenta que usa este token perde o acesso agora.');
    await clicar(botao('Cancelar'));
    expect(servico.revogarToken).not.toHaveBeenCalled();
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Revogar token Codex');

    await clicar(botao('Revogar token Codex'));
    await clicar(botao('Revogar'));
    expect(servico.revogarToken).toHaveBeenCalledWith('t1');
    expect(texto()).toContain('Token Codex revogado.');
    expect(texto()).toContain('Desligado');
  });

  it('copiar comando do Claude Code cria o token que falta e monta o comando com o endereço', async () => {
    await abrir();
    await clicar(botao('Copiar comando'));
    expect(servico.criarToken).toHaveBeenCalledWith('Claude Code');
    const comando = servico.copiarTexto.mock.calls[0][0] as string;
    expect(comando).toContain(`lembretes ${ENDERECO}`);
    expect(comando).toContain(`Bearer ${servico.tokens[0].token}`);
  });

  it('Conectar do Claude Desktop pede confirmação antes de gravar e avisa para reabrir', async () => {
    await abrir();
    await clicar(botao('Conectar Claude Desktop'));
    expect(servico.previaConexao).toHaveBeenCalledWith('claudeDesktop');
    expect(servico.conectarCliente).not.toHaveBeenCalled();
    expect(texto()).toContain('cópia .bak');
    await clicar(botao('Gravar configuração'));
    expect(servico.conectarCliente).toHaveBeenCalledWith('claudeDesktop');
    expect(texto()).toContain('Feche e abra o Claude Desktop');
  });

  it('Cancelar a confirmação não grava nada', async () => {
    await abrir();
    await clicar(botao('Conectar Codex'));
    await clicar(botao('Cancelar'));
    expect(servico.conectarCliente).not.toHaveBeenCalled();
    expect(texto()).not.toContain('Gravar configuração');
  });

  it('no /app web mostra só o aviso e não chama nenhum comando (CA-14)', async () => {
    servico.noApp = false;
    await abrir();
    expect(texto()).toContain('A conexão com IA se faz no app do PC.');
    expect(texto()).not.toContain('Tokens');
    expect(servico.listarTokens).not.toHaveBeenCalled();
    expect(servico.estadoServidor).not.toHaveBeenCalled();
  });
});
