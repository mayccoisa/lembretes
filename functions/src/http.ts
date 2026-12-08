/**
 * Porta HTTP da função `mcp` (fatias 5 e 6 do docs/plano-mcp-nuvem.md): Request da Web entra,
 * Response sai. O `index.ts` só traduz o pedido do Express; o teste chama `tratar` direto.
 *
 * Metadata continua no `responder` puro da fatia 1. Aqui entram CORS, Origin, limites por IP e
 * por conta, as rotas `/oauth/*` e o `/mcp` autenticado.
 */
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/server';
import { ESCOPO, enderecos, responder, CAMINHO_AS, CAMINHO_PRM, CAMINHO_PRM_RAIZ } from './rotas';
import { autorizar, decidir, descreverPedido, ErroOAuth, registrar, revogar, trocarToken, validarAcesso, type Dependencias } from './oauth';
import { criarServidorDaConta } from './servidorConta';

/** Ferramentas de leitura (readOnlyHint no contrato): só elas passam pelo limite em memória. */
const LEITURAS = new Set(['entender_lembretes', 'resumo_vencimentos_hoje', 'listar_lacos', 'listar_tags', 'listar_pastas']);
const ORIGENS_MCP = new Set(['https://claude.ai', 'https://chatgpt.com']);

/** Janela fixa por chave, por instância. Junto do `maxInstances` segura abuso sem escrita no banco. */
export class Limitador {
  private contas = new Map<string, { inicio: number; usados: number }>();
  constructor(private maximo: number, private janelaMs: number) {}
  /** Devolve 0 se passou ou o instante em que libera. */
  consumir(chave: string, agora = Date.now()) {
    const atual = this.contas.get(chave);
    if (!atual || agora - atual.inicio >= this.janelaMs) {
      if (this.contas.size > 5000) this.contas.clear();
      this.contas.set(chave, { inicio: agora, usados: 1 });
      return 0;
    }
    if (atual.usados >= this.maximo) return atual.inicio + this.janelaMs;
    atual.usados += 1;
    return 0;
  }
}

export interface Limites {
  oauthPorIp: Limitador;
  leituraPorConta: Limitador;
}

export const criarLimites = (oauthPorMinuto = 30): Limites => ({
  oauthPorIp: new Limitador(oauthPorMinuto, 60_000),
  leituraPorConta: new Limitador(120, 60_000),
});

/** Rotas de OAuth com limite por IP (30 por minuto por rota). */
const ROTAS_LIMITADAS = new Set(['/oauth/authorize', '/oauth/token', '/oauth/register', '/oauth/pedido', '/oauth/aprovar', '/oauth/revoke']);

/**
 * IP de quem chamou atrás do Hosting: o último valor do X-Forwarded-For é o que o Google acrescenta;
 * os anteriores vêm do cliente e podem ser inventados.
 */
export function ipDoPedido(xForwardedFor: string | undefined | null, reserva: string) {
  const partes = (xForwardedFor ?? '').split(',').map((p) => p.trim()).filter(Boolean);
  return partes[partes.length - 1] ?? reserva;
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, Accept, Mcp-Protocol-Version, Mcp-Session-Id, Last-Event-ID',
  'Access-Control-Expose-Headers': 'WWW-Authenticate, Mcp-Session-Id',
  'Access-Control-Max-Age': '600',
};

/** Caminhos que um navegador de outro site pode chamar: sem cookie, a credencial é só o Bearer. */
const COM_CORS = new Set(['/mcp', CAMINHO_PRM, CAMINHO_PRM_RAIZ, CAMINHO_AS, '/oauth/token', '/oauth/register', '/oauth/revoke']);

function json(status: number, corpo: unknown, extra: Record<string, string> = {}) {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { 'Cache-Control': 'no-store', 'Content-Type': 'application/json; charset=utf-8', ...extra },
  });
}

const erro = (e: ErroOAuth) => json(e.status, { error: e.codigo, error_description: e.message });

function normalizar(caminho: string) {
  return caminho.length > 1 ? caminho.replace(/\/+$/, '') : caminho;
}

const CORPO_MAX = 16 * 1024;

/** Lê o corpo com teto: pedido de OAuth legítimo cabe folgado em 16 KB. */
async function lerTexto(req: Request) {
  if (Number(req.headers.get('content-length') ?? 0) > CORPO_MAX) throw new ErroOAuth(413, 'invalid_request', 'Corpo grande demais.');
  const texto = await req.text();
  if (texto.length > CORPO_MAX) throw new ErroOAuth(413, 'invalid_request', 'Corpo grande demais.');
  return texto;
}

async function lerJson(req: Request): Promise<Record<string, unknown> | null> {
  try { return JSON.parse(await lerTexto(req)) as Record<string, unknown>; } catch (e) { if (e instanceof ErroOAuth) throw e; return null; }
}

async function lerFormulario(req: Request) {
  const texto = await lerTexto(req);
  if ((req.headers.get('content-type') ?? '').includes('application/json')) {
    const obj = JSON.parse(texto || '{}') as Record<string, unknown>;
    return new URLSearchParams(Object.entries(obj).map(([k, v]) => [k, String(v)]));
  }
  return new URLSearchParams(texto);
}

/** client_secret_basic: só o client_id interessa; clientes públicos não têm segredo para conferir. */
function clientIdDoBasic(req: Request) {
  const auth = req.headers.get('authorization') ?? '';
  if (!auth.startsWith('Basic ')) return null;
  const [id] = Buffer.from(auth.slice(6), 'base64').toString('utf8').split(':');
  return id ? decodeURIComponent(id) : null;
}

function bearer(req: Request) {
  const auth = req.headers.get('authorization') ?? '';
  return auth.startsWith('Bearer ') ? auth.slice(7).trim() : null;
}

function origemMcpPermitida(origem: string | null) {
  if (!origem) return true; // cliente nativo não manda Origin
  if (ORIGENS_MCP.has(origem)) return true;
  try {
    const url = new URL(origem);
    return url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  } catch { return false; }
}

function horaDeLiberar(instante: number) {
  return new Date(instante).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });
}

async function tratarMcp(req: Request, deps: Dependencias, limites: Limites) {
  if (!origemMcpPermitida(req.headers.get('origin'))) {
    return json(403, { error: 'forbidden', error_description: 'Origem não permitida.' });
  }
  if (req.method !== 'POST') return json(405, { error: 'invalid_request', error_description: 'Este servidor só aceita POST.' }, { Allow: 'POST, OPTIONS' });

  const e = enderecos(deps.config);
  const token = bearer(req);
  const conta = token ? await validarAcesso(deps, token) : null;
  if (!conta) {
    // Sem credencial: sem código de erro (RFC 6750, 3.1). Com credencial ruim: invalid_token.
    const extra = token ? ', error="invalid_token"' : '';
    return json(401, { error_description: 'Entre com a conta do Lembretes para usar este servidor.' }, {
      'WWW-Authenticate': `Bearer resource_metadata="${e.prm}", scope="${ESCOPO}"${extra}`,
    });
  }

  const texto = await req.text();
  try {
    const msg = JSON.parse(texto) as { id?: unknown; method?: string; params?: { name?: string } };
    if (msg.method === 'tools/call' && LEITURAS.has(msg.params?.name ?? '')) {
      const libera = limites.leituraPorConta.consumir(conta.uid);
      if (libera) {
        return json(200, {
          jsonrpc: '2.0', id: msg.id ?? null,
          result: { isError: true, content: [{ type: 'text', text: `Limite de 120 leituras por minuto atingido. Tente de novo às ${horaDeLiberar(libera)}.` }] },
        });
      }
    }
  } catch { /* corpo inválido: o transporte responde o erro JSON-RPC certo */ }

  // Sem sessão e com resposta JSON (seção 2.1): um servidor por requisição, preso ao uid do token.
  const servidor = criarServidorDaConta(deps.db, conta.uid);
  const transporte = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await servidor.connect(transporte);
  try {
    return await transporte.handleRequest(new Request(req.url, { method: 'POST', headers: req.headers, body: texto }));
  } finally {
    void servidor.close();
  }
}

async function tratarOAuth(req: Request, caminho: string, deps: Dependencias, limites: Limites, ip: string): Promise<Response> {
  const metodo = req.method;
  const url = new URL(req.url);
  if (ROTAS_LIMITADAS.has(caminho) && limites.oauthPorIp.consumir(`${caminho} ${ip}`)) {
    return json(429, { error: 'slow_down', error_description: 'Muitas tentativas. Espere um minuto.' }, { 'Retry-After': '60' });
  }

  if (caminho === '/oauth/authorize' && metodo === 'GET') {
    const r = await autorizar(deps, url.searchParams);
    const destino = r.tipo === 'redirecionar' ? r.url
      : r.tipo === 'consentimento' ? `${deps.config.origem}/app/autorizar?pedido=${encodeURIComponent(r.pedidoId)}`
      : `${deps.config.origem}/app/autorizar?erro=${r.codigo}`;
    return new Response(null, { status: 302, headers: { Location: destino, 'Cache-Control': 'no-store' } });
  }
  if (caminho === '/oauth/pedido' && metodo === 'GET') {
    return json(200, await descreverPedido(deps, url.searchParams.get('id') ?? '', bearer(req)));
  }
  if (caminho === '/oauth/aprovar' && metodo === 'POST') {
    const corpo = ((await lerJson(req)) ?? {}) as { pedido?: string; permitir?: boolean };
    return json(200, { redirecionar: await decidir(deps, String(corpo.pedido ?? ''), corpo.permitir === true, bearer(req)) });
  }
  if (caminho === '/oauth/token' && metodo === 'POST') {
    const p = await lerFormulario(req);
    const basic = clientIdDoBasic(req);
    if (basic && !p.get('client_id')) p.set('client_id', basic);
    return json(200, await trocarToken(deps, p));
  }
  if (caminho === '/oauth/revoke' && metodo === 'POST') {
    await revogar(deps, (await lerFormulario(req)).get('token') ?? '');
    return new Response(null, { status: 200, headers: { 'Cache-Control': 'no-store' } });
  }
  if (caminho === '/oauth/register' && metodo === 'POST') {
    const corpo = await lerJson(req);
    if (!corpo) throw new ErroOAuth(400, 'invalid_client_metadata', 'Corpo JSON inválido.');
    return json(201, await registrar(deps, corpo));
  }
  return json(405, { error: 'invalid_request', error_description: 'Método ou endereço não suportado.' });
}

export async function tratar(req: Request, deps: Dependencias, limites: Limites, ip = 'desconhecido'): Promise<Response> {
  const caminho = normalizar(new URL(req.url).pathname);
  const cors = COM_CORS.has(caminho);
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: cors ? 204 : 405, headers: cors ? { ...CORS, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' } : {} });
  }
  let resposta: Response;
  try {
    if (caminho === '/mcp') resposta = await tratarMcp(req, deps, limites);
    else if (caminho.startsWith('/oauth/')) resposta = await tratarOAuth(req, caminho, deps, limites, ip);
    else {
      const r = responder({ metodo: req.method, caminho }, deps.config);
      resposta = new Response(r.corpo, { status: r.status, headers: r.cabecalhos });
    }
  } catch (falha) {
    if (falha instanceof ErroOAuth) resposta = erro(falha);
    else {
      console.error('mcp: falha inesperada', (falha as Error).message);
      resposta = json(500, { error: 'server_error', error_description: 'Falha inesperada. Tente de novo.' });
    }
  }
  if (cors) for (const [k, v] of Object.entries(CORS)) resposta.headers.set(k, v);
  return resposta;
}
