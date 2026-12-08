/**
 * Comandos nativos do Conectar IA, fora do tauriBridge: só a tela do Conectar IA usa, então o
 * conectarIaService carrega este módulo sob demanda e o boot do mural não paga por ele.
 */
import type { ClienteIa, EstadoServidorMcp, PreviaConexaoCliente, ResultadoConexaoCliente, TokenMcp } from '../contracts/conectarIa';

/** Tokens do MCP local (Conectar IA). Só ativos, mais novo primeiro. */
export async function tauriListarTokensMcp(): Promise<TokenMcp[]> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<TokenMcp[]>('listar_tokens_mcp');
}

export async function tauriCriarTokenMcp(nome: string): Promise<TokenMcp> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<TokenMcp>('criar_token_mcp', { nome });
}

export async function tauriRevogarTokenMcp(id: string): Promise<void> {
  const { invoke } = await import('@tauri-apps/api/core');
  await invoke('revogar_token_mcp', { id });
}

export async function tauriEstadoServidorMcp(): Promise<EstadoServidorMcp> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<EstadoServidorMcp>('estado_servidor_mcp');
}

export async function tauriDefinirPortaMcp(porta: number): Promise<EstadoServidorMcp> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<EstadoServidorMcp>('definir_porta_mcp', { porta });
}

export async function tauriPreviaConexaoClienteIa(cliente: ClienteIa): Promise<PreviaConexaoCliente> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<PreviaConexaoCliente>('previa_conexao_cliente_ia', { cliente });
}

export async function tauriConectarClienteIa(cliente: ClienteIa): Promise<ResultadoConexaoCliente> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<ResultadoConexaoCliente>('conectar_cliente_ia', { cliente });
}
