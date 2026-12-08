/**
 * Única porta dos tokens do MCP local (Conectar IA). Os tokens moram só no SQLite do PC:
 * fora do app nativo (/app web e navegador de desenvolvimento) não existe comando nem
 * armazenamento, e o serviço responde indisponível (RN-18 e RN-19).
 */
import type { ClienteIa, EstadoServidorMcp, PreviaConexaoCliente, ResultadoConexaoCliente, TokenMcp } from '../contracts/conectarIa';
import { emAmbienteTauri } from './tauriBridge';

// Os comandos nativos só servem à tela do Conectar IA: carregam sob demanda, fora do boot.
const carregarPonte = () => import('./tauriBridgeConectarIa');

export const MENSAGEM_CONECTAR_IA_INDISPONIVEL = 'A conexão com IA se faz no app do PC.';

export function disponivel(): boolean {
  return emAmbienteTauri();
}

function exigirApp(): void {
  if (!disponivel()) throw new Error(MENSAGEM_CONECTAR_IA_INDISPONIVEL);
}

/** Fora do app nativo nenhum token existe, então a lista é vazia em vez de erro. */
export async function listarTokens(): Promise<TokenMcp[]> {
  if (!disponivel()) return [];
  const { tauriListarTokensMcp } = await carregarPonte();
  return tauriListarTokensMcp();
}

export async function criarToken(nome: string): Promise<TokenMcp> {
  exigirApp();
  const { tauriCriarTokenMcp } = await carregarPonte();
  return tauriCriarTokenMcp(nome);
}

export async function revogarToken(id: string): Promise<void> {
  exigirApp();
  const { tauriRevogarTokenMcp } = await carregarPonte();
  await tauriRevogarTokenMcp(id);
}

/** Fora do app nativo não existe servidor: responde desligado sem chamar comando (CA-14). */
export async function estadoServidor(): Promise<EstadoServidorMcp> {
  if (!disponivel()) return { tipo: 'desligado' };
  const { tauriEstadoServidorMcp } = await carregarPonte();
  return tauriEstadoServidorMcp();
}

export async function definirPorta(porta: number): Promise<EstadoServidorMcp> {
  exigirApp();
  const { tauriDefinirPortaMcp } = await carregarPonte();
  return tauriDefinirPortaMcp(porta);
}

export async function previaConexao(cliente: ClienteIa): Promise<PreviaConexaoCliente> {
  exigirApp();
  const { tauriPreviaConexaoClienteIa } = await carregarPonte();
  return tauriPreviaConexaoClienteIa(cliente);
}

/**
 * Grava a entrada lembretes na configuração da ferramenta (Claude Desktop pela ponte, Codex por
 * HTTP), com backup .bak, usando o token com o nome dela (o app cria quando falta).
 */
export async function conectarCliente(cliente: ClienteIa): Promise<ResultadoConexaoCliente> {
  exigirApp();
  const { tauriConectarClienteIa } = await carregarPonte();
  return tauriConectarClienteIa(cliente);
}

export async function copiarTexto(texto: string): Promise<void> {
  await navigator.clipboard.writeText(texto);
}
