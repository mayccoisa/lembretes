import { initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore } from 'firebase-admin/firestore'
import { defineSecret } from 'firebase-functions/params'
import { onRequest } from 'firebase-functions/v2/https'
import { criarLimites, ipDoPedido, tratar } from './http.js'

// Origem pública que o cliente de IA enxerga (decisão P8). Não é segredo; a variável só existe
// para um canal de preview poder responder com o próprio endereço.
const ORIGEM_PADRAO = 'https://lembretes-mayccoisa.web.app'

// Chave do HMAC dos tokens (seção 2.5). Em produção vem do Secret Manager; no emulador, da
// variável MCP_HMAC_CHAVE_TESTE, para nenhuma chave morar em arquivo.
const CHAVE_HMAC = defineSecret('MCP_HMAC_CHAVE')

initializeApp()
const db = getFirestore()
const limites = criarLimites()

function chave() {
  if (process.env.FUNCTIONS_EMULATOR === 'true' && process.env.MCP_HMAC_CHAVE_TESTE) return process.env.MCP_HMAC_CHAVE_TESTE
  return CHAVE_HMAC.value()
}

export const mcp = onRequest(
  {
    region: 'southamerica-east1', // mesma região do Firestore (pré-voo, 08/12/2026)
    minInstances: 0, // decisão P6
    maxInstances: 5,
    memory: '256MiB',
    timeoutSeconds: 30,
    invoker: 'public',
    secrets: [CHAVE_HMAC],
  },
  async (req, res) => {
    const origem = (process.env.ORIGEM_PUBLICA || ORIGEM_PADRAO).replace(/\/+$/, '')
    const cabecalhos = new Headers()
    for (const [nome, valor] of Object.entries(req.headers)) {
      if (typeof valor === 'string') cabecalhos.set(nome, valor)
      else if (Array.isArray(valor)) cabecalhos.set(nome, valor.join(', '))
    }
    const comCorpo = !['GET', 'HEAD', 'OPTIONS'].includes(req.method)
    const pedido = new Request(new URL(req.originalUrl || req.url, origem), {
      method: req.method,
      headers: cabecalhos,
      body: comCorpo && req.rawBody ? new Uint8Array(req.rawBody) : undefined,
    })
    const resposta = await tratar(pedido, {
      db,
      config: { origem },
      chave: chave(),
      verificarIdToken: (token) => getAuth().verifyIdToken(token, true),
    }, limites, ipDoPedido(req.get('x-forwarded-for'), req.ip ?? 'desconhecido'))
    res.status(resposta.status)
    resposta.headers.forEach((valor, nome) => res.setHeader(nome, valor))
    res.send(Buffer.from(await resposta.arrayBuffer()))
  },
)
