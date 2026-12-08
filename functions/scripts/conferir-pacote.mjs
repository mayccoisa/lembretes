/**
 * Confere o pacote de functions/lib fora do repositório de origem: carrega servidorConta.js (que lê
 * o contrato pelo readFileSync) e lista as ferramentas por um cliente MCP em memória.
 * Esperado: 13 ferramentas, sem excluir_laco (P5). Uso: node functions/scripts/conferir-pacote.mjs
 */
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { criarServidorDaConta } from '../lib/servidorConta.js';

const app = initializeApp({ projectId: 'demo-lembretes' }, 'conferir-pacote');
const [lado, outro] = InMemoryTransport.createLinkedPair();
await criarServidorDaConta(getFirestore(app), 'conta-de-conferencia').connect(outro);
const client = new Client({ name: 'conferir-pacote', version: '1.0.0' });
await client.connect(lado);
const { tools } = await client.listTools();
await client.close();
const nomes = tools.map((t) => t.name);
if (nomes.length !== 13 || nomes.includes('excluir_laco')) {
  console.error('Pacote com ferramentas inesperadas:', nomes.join(', '));
  process.exit(1);
}
console.log(`Pacote ok: ${nomes.length} ferramentas, sem excluir_laco.`);
