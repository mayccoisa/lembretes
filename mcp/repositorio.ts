/**
 * Porta de dados das ferramentas MCP (fatia 2 do docs/plano-mcp-nuvem.md).
 *
 * `registrarFerramentas` só conhece esta interface. O SQLite local (`criarRepositorioSqlite`,
 * em banco.ts) responde de forma síncrona; o Firestore da nuvem vai responder com Promise.
 * Por isso todo método devolve `Resultado<T>` e quem chama sempre usa `await`.
 */
import type { AtualizarLacoInput, NovoLacoInput } from '../src/contracts/laco';
import type { LacoMcp, PastaDoLaco, PastaMcp, ResumoHojeMcp, TagMcp } from './banco';

export type Resultado<T> = T | Promise<T>;

export interface RepositorioLembretes {
  resumoHoje(): Resultado<ResumoHojeMcp>;
  listarTodos(): Resultado<LacoMcp[]>;
  criarOuAtualizarLaco(
    input: NovoLacoInput,
    pastaRef?: string | null
  ): Resultado<{ acao: 'criado' | 'atualizado'; laco: LacoMcp }>;
  atualizarLaco(input: AtualizarLacoInput): Resultado<LacoMcp>;
  desfazerLaco(id: string): Resultado<LacoMcp>;
  reamarrarLaco(id: string): Resultado<LacoMcp>;
  /**
   * Opcional: o repositório da conta não apaga laço (decisão P5, 08/12/2026), e sem este
   * método a ferramenta `excluir_laco` não é registrada.
   */
  excluirLaco?(id: string): Resultado<{ excluido: boolean }>;
  listarTags(): Resultado<{ total: number; tags: TagMcp[] }>;
  listarPastas(): Resultado<{ total: number; pastas: PastaMcp[]; semPasta: { lacosAtivos: number } }>;
  resolverPasta(ref: string): Resultado<PastaDoLaco>;
  criarPasta(nome: string): Resultado<PastaMcp>;
  renomearPasta(ref: string, novoNome: string): Resultado<PastaMcp & { nomeAnterior: string }>;
  apagarPasta(ref: string): Resultado<{ pastaApagada: PastaDoLaco; lacosDevolvidosParaSemPasta: number }>;
  moverLacoParaPasta(lacoId: string, pastaRef: string | null): Resultado<{ mudou: boolean; laco: LacoMcp }>;
}
