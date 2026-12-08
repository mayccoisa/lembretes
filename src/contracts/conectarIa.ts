/**
 * Conectar IA: tipos e regras puras dos tokens do MCP local, sem I/O.
 * A mesma validação de nome roda no Rust (src-tauri/src/mcp/tokens.rs), que é a defesa final.
 */
import { semAcento } from './tagBase';

export interface TokenMcp {
  id: string;
  nome: string;
  /** Valor em claro, copiável enquanto o token estiver ativo (RN-07). */
  token: string;
  criadoEm: string;
  /** null quando o token nunca foi usado. */
  ultimoUsoEm: string | null;
}

export const PREFIXO_TOKEN_MCP = 'lmb_';
export const TAMANHO_MAXIMO_NOME_TOKEN = 40;
export const SUGESTOES_NOME_TOKEN = ['Claude Desktop', 'Claude Code', 'Codex'] as const;

export const MENSAGEM_ERRO_NOME_TOKEN = {
  vazio: 'Dê um nome para o token.',
  longo: `Use até ${TAMANHO_MAXIMO_NOME_TOKEN} caracteres.`,
  repetido: 'Já existe um token com esse nome.',
} as const;

/** Pontas aparadas e espaços repetidos juntos. Mantém caixa e acento para exibir. */
export function normalizarNomeToken(bruto: unknown): string {
  if (typeof bruto !== 'string') return '';
  return bruto.trim().replace(/\s+/g, ' ');
}

function chaveNomeToken(nome: string): string {
  return semAcento(normalizarNomeToken(nome)).toLocaleLowerCase('pt-BR');
}

/**
 * RN-06: nome obrigatório de 1 a 40 caracteres, sem repetir entre os ativos (caixa e acento
 * não diferenciam). Devolve a mensagem para a tela ou null quando o nome serve.
 */
export function validarNomeToken(nome: string, ativos: readonly Pick<TokenMcp, 'nome'>[]): string | null {
  const normalizado = normalizarNomeToken(nome);
  if (!normalizado) return MENSAGEM_ERRO_NOME_TOKEN.vazio;
  if ([...normalizado].length > TAMANHO_MAXIMO_NOME_TOKEN) return MENSAGEM_ERRO_NOME_TOKEN.longo;
  const chave = chaveNomeToken(normalizado);
  return ativos.some((ativo) => chaveNomeToken(ativo.nome) === chave) ? MENSAGEM_ERRO_NOME_TOKEN.repetido : null;
}

/** Comando que a pessoa cola no terminal para ligar o Claude Code ao servidor HTTP local. */
export function montarComandoClaudeCode(endereco: string, token: string): string {
  return `claude mcp add --transport http --scope user lembretes ${endereco} --header "Authorization: Bearer ${token}"`;
}

/** Porta padrão do servidor HTTP local, enquanto a troca de porta (fatia 7) não existe. */
export const PORTA_PADRAO_MCP = 49872;

/** Estado do servidor HTTP local como o comando `estado_servidor_mcp` devolve. */
export type EstadoServidorMcp =
  | { tipo: 'desligado' }
  | { tipo: 'ligado'; porta: number; endereco: string }
  | { tipo: 'portaOcupada'; porta: number; outroLembretes: boolean }
  | { tipo: 'erro'; mensagem: string };

/** Ferramentas com botão "Conectar" na tela. Claude Code usa o comando copiado. */
export type ClienteIa = 'claudeDesktop' | 'codex';

/** Onde a configuração será gravada e o trecho, com o token oculto. caminho nulo: ferramenta não achada. */
export type PreviaConexaoCliente = { caminho: string | null; existe: boolean; trecho: string };
export type ResultadoConexaoCliente = { caminho: string; backup: string | null; mensagem: string };

export function enderecoMcp(porta: number): string {
  return `http://127.0.0.1:${porta}/mcp`;
}

/** Mostra só o começo e o fim do token: lmb_8f2k••••Qz. */
export function mascararToken(token: string): string {
  const inicio = PREFIXO_TOKEN_MCP.length + 4;
  if (token.length <= inicio + 2) return token;
  return `${token.slice(0, inicio)}••••${token.slice(-2)}`;
}

/** "nunca usado", "usado agora", "usado há 5 min", "usado há 3 h" ou "usado há 2 dias". */
export function rotuloUltimoUso(ultimoUsoEm: string | null, agora: Date = new Date()): string {
  if (!ultimoUsoEm) return 'nunca usado';
  const ms = agora.getTime() - new Date(ultimoUsoEm).getTime();
  if (!Number.isFinite(ms) || ms < 60_000) return 'usado agora';
  const min = Math.floor(ms / 60_000);
  if (min < 60) return `usado há ${min} min`;
  const horas = Math.floor(min / 60);
  if (horas < 24) return `usado há ${horas} h`;
  const dias = Math.floor(horas / 24);
  return `usado há ${dias} ${dias === 1 ? 'dia' : 'dias'}`;
}
