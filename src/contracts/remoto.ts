/**
 * Contrato do laço na conta (Firestore `usuarios/{uid}/lembretes/{id}`).
 *
 * Saiu de src/services/sincronizacaoService.ts na fatia 2 do docs/plano-mcp-nuvem.md para o app,
 * o desktop e a função MCP da nuvem gravarem e lerem exatamente o mesmo formato. Puro: sem Firebase.
 */
import { z } from 'zod';
import type { EstadoLaco, Laco } from './laco';

const imagemSchema = z.object({
  id: z.uuid(), hash: z.string().regex(/^[a-f0-9]{64}$/), extensao: z.string().regex(/^[a-z0-9]{1,16}$/),
});
const dataIso = z.string().refine((valor) => Number.isFinite(Date.parse(valor)));
export const remotoSchema = z.object({
  id: z.uuid(), revisao: z.uuid(), imagem: imagemSchema.nullable(),
  titulo: z.string(), modo: z.enum(['texto', 'checklist']), texto: z.string(),
  itens: z.array(z.object({ id: z.string(), texto: z.string(), concluido: z.boolean() })),
  corFita: z.enum(['carmim', 'ambar', 'salvia', 'ceu', 'lavanda', 'pessego']),
  imagemNome: z.string().nullable(), fixado: z.boolean(),
  // Documento gravado antes da ordem manual não tem o campo: aceito como nulo.
  ordem: z.string().max(200).nullable().optional(),
  // Documento gravado antes das tags não tem o campo: aceito como lista vazia.
  tags: z.array(z.string().max(64)).max(20).optional(), lembrarEm: dataIso.nullable(),
  recorrencia: z.enum(['diaria', 'dias-uteis', 'semanal', 'mensal', 'intervalo-horas', 'intervalo-dias']).nullable(),
  intervaloRecorrencia: z.number().int().positive(), ocultoAte: dataIso.nullable(),
  chaveExterna: z.string().nullable(), canalOrigem: z.string().nullable(),
  estado: z.enum(['ativo', 'desfeito']), desfeitoEm: dataIso.nullable(),
  // Laço na Entrada vai como ativo + entrada: o desktop v0.6.0 só conhece ativo e desfeito.
  entrada: z.boolean().optional(),
  createdAt: dataIso, updatedAt: dataIso, deletedAt: dataIso.nullable(), syncVersion: z.number().int().positive(),
});
export type Remoto = z.infer<typeof remotoSchema>;
export type ImagemRemota = z.infer<typeof imagemSchema>;

/** Última escrita vence: `updatedAt`, com desempate por `syncVersion`; exclusão só vai para a conta. */
export function deveEnviar(local: Laco, remoto?: Remoto): boolean {
  if (!remoto) return true;
  if (Boolean(local.deletedAt) !== Boolean(remoto.deletedAt)) return Boolean(local.deletedAt);
  if (local.deletedAt && remoto.deletedAt) return false;
  const tempo = Date.parse(local.updatedAt) - Date.parse(remoto.updatedAt);
  return tempo > 0 || (tempo === 0 && local.syncVersion > remoto.syncVersion);
}

export function paraRemoto(local: Laco, imagem: ImagemRemota | null): Remoto {
  const conteudo = local.deletedAt ? {
    ...local, titulo: '', texto: '', itens: [], imagemNome: null, chaveExterna: null, canalOrigem: null,
    lembrarEm: null, ocultoAte: null, recorrencia: null, tags: [],
  } : local;
  const { estado, ...resto } = conteudo;
  const marca = estado === 'entrada' ? { estado: 'ativo', entrada: true } : { estado };
  return remotoSchema.parse({ ...resto, ...marca, imagem, revisao: crypto.randomUUID() });
}

/** Inverso de paraRemoto: devolve os campos do laço local, com a Entrada de volta no estado. */
export function deRemoto(remoto: Remoto): Omit<Remoto, 'imagem' | 'revisao' | 'entrada' | 'estado'> & { estado: EstadoLaco } {
  const { imagem: _imagem, revisao: _revisao, entrada, estado, ...dados } = remoto;
  return { ...dados, estado: entrada && estado === 'ativo' ? 'entrada' : estado };
}

export function lerRemoto(id: string, dados: unknown): Remoto {
  const remoto = remotoSchema.parse(dados);
  if (remoto.id !== id) throw new Error('Identificador do lembrete remoto inválido.');
  return remoto;
}
