/**
 * Conexões de IA da conta (MCP na nuvem, fatia 8 do docs/plano-mcp-nuvem.md).
 * O documento vive em usuarios/{uid}/conexoes_ia/{conexaoId} e só a função grava nele;
 * o app lê e apaga (apagar desconecta: a próxima chamada daquela IA recebe 401).
 */

/** Endereço que a pessoa cola no Claude, no ChatGPT ou no Claude Code. */
export const ENDERECO_CONECTOR_IA = 'https://lembretes-mayccoisa.web.app/mcp';

/** Tutorial público no site, usado pelo /app no navegador. */
export const CAMINHO_TUTORIAL_CONECTAR_IA = '/conectar-ia';

export interface ConexaoIa {
  id: string;
  clienteNome: string;
  /** ISO 8601 ou null quando o servidor ainda não gravou. */
  criadaEm: string | null;
  ultimoUsoEm: string | null;
}

/** Data do Firestore (Timestamp), Date ou texto ISO viram ISO; o resto vira null. */
export function paraIso(valor: unknown): string | null {
  if (valor == null) return null;
  if (typeof valor === 'string') return Number.isFinite(Date.parse(valor)) ? new Date(valor).toISOString() : null;
  if (valor instanceof Date) return Number.isFinite(valor.getTime()) ? valor.toISOString() : null;
  if (typeof valor === 'object' && typeof (valor as { toDate?: unknown }).toDate === 'function') {
    return paraIso((valor as { toDate: () => Date }).toDate());
  }
  return null;
}

/** Documento cru para ConexaoIa; conexão revogada fica de fora (devolve null). */
export function conexaoDeDocumento(id: string, dados: Record<string, unknown>): ConexaoIa | null {
  if (paraIso(dados.revogadaEm)) return null;
  const nome = typeof dados.clienteNome === 'string' && dados.clienteNome.trim() ? dados.clienteNome.trim() : 'IA sem nome';
  return { id, clienteNome: nome.slice(0, 80), criadaEm: paraIso(dados.criadaEm), ultimoUsoEm: paraIso(dados.ultimoUsoEm) };
}

/** Mais recente primeiro, pelo último uso e depois pela criação. */
export function ordenarConexoes(lista: ConexaoIa[]): ConexaoIa[] {
  const chave = (c: ConexaoIa) => c.ultimoUsoEm ?? c.criadaEm ?? '';
  return [...lista].sort((a, b) => chave(b).localeCompare(chave(a)));
}

/** "8 de dez. de 2026" no fuso de quem está vendo; sem data, "sem registro". */
export function formatarDataConexao(iso: string | null): string {
  if (!iso) return 'sem registro';
  return new Date(iso).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' });
}
