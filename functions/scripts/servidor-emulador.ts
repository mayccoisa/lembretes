/**
 * Servidor local da função `mcp` sobre os emuladores (Firestore 8080, Auth 9099), para a página
 * /app/autorizar no `npm run web:dev` e para o MCP Inspector. Não publica nada.
 *
 *   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 \
 *   MCP_HMAC_CHAVE_TESTE=qualquer-valor npx tsx functions/scripts/servidor-emulador.ts
 *
 * A origem pública vira http://127.0.0.1:<porta>, então a metadata aponta para cá.
 */
import { createServer } from 'node:http';
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { criarLimites, tratar } from '../src/http';

if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST || !process.env.MCP_HMAC_CHAVE_TESTE) {
  console.error('Defina FIRESTORE_EMULATOR_HOST, FIREBASE_AUTH_EMULATOR_HOST e MCP_HMAC_CHAVE_TESTE.');
  process.exit(1);
}
const porta = Number(process.env.PORTA ?? 5055);
const origem = process.env.ORIGEM_PUBLICA ?? `http://127.0.0.1:${porta}`;
initializeApp({ projectId: 'demo-lembretes' });
const deps = {
  db: getFirestore(),
  config: { origem },
  chave: process.env.MCP_HMAC_CHAVE_TESTE,
  verificarIdToken: (t: string) => getAuth().verifyIdToken(t, true),
};
const limites = criarLimites();

createServer(async (req, res) => {
  const partes: Buffer[] = [];
  for await (const parte of req) partes.push(parte as Buffer);
  const cabecalhos = new Headers();
  for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') cabecalhos.set(k, v);
  const comCorpo = !['GET', 'HEAD', 'OPTIONS'].includes(req.method ?? 'GET');
  const resposta = await tratar(new Request(new URL(req.url ?? '/', origem), {
    method: req.method, headers: cabecalhos, body: comCorpo ? Buffer.concat(partes) : undefined,
  }), deps, limites, req.socket.remoteAddress ?? 'local');
  res.statusCode = resposta.status;
  resposta.headers.forEach((v, k) => res.setHeader(k, v));
  res.end(Buffer.from(await resposta.arrayBuffer()));
}).listen(porta, '127.0.0.1', () => console.log(`mcp local em ${origem}/mcp`));
