/**
 * Servidor MCP preso a uma conta: as ferramentas do contrato (mcp/ferramentas.ts) sobre o
 * repositório Firestore do `uid`. O `uid` vem de quem chama (o token, na fatia 6), nunca do pedido.
 */
import type { Firestore } from 'firebase-admin/firestore';
import { McpServer } from '@modelcontextprotocol/server';
import { GUIA_AGENTE, registrarFerramentas } from '../../mcp/ferramentas';
import { criarRepositorioFirestore } from './repositorioFirestore';

export function criarServidorDaConta(db: Firestore, uid: string): McpServer {
  const server = new McpServer({ name: 'lembretes', version: '0.6.0' }, { instructions: GUIA_AGENTE });
  registrarFerramentas(server, criarRepositorioFirestore(db, uid));
  return server;
}
