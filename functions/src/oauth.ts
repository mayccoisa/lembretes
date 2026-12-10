/**
 * Servidor de autorização próprio (fatia 5 do docs/plano-mcp-nuvem.md, decisão P1).
 *
 * Firebase Auth só diz quem é a pessoa; o resto (cliente, pedido, código, tokens e conexão) mora
 * aqui. Tudo que é tempo, banco, chave e rede entra por `Dependencias`, para o mesmo código rodar
 * no emulador, no teste e no Cloud Functions.
 *
 * Tokens são opacos e só o HMAC-SHA256 deles vai para o banco (seção 2.5): vazamento de
 * `mcp_tokens` não entrega token usável.
 */
import { createHash, createHmac, randomBytes } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { request as httpsRequest } from 'node:https';
import { isIP } from 'node:net';
import type { Firestore, Transaction } from 'firebase-admin/firestore';
import { ESCOPO, enderecos, type Configuracao } from './rotas';

export const ACESSO_MS = 60 * 60 * 1000;
export const RENOVACAO_MS = 60 * 24 * 60 * 60 * 1000;
export const CODIGO_MS = 60 * 1000;
export const PEDIDO_MS = 10 * 60 * 1000;
export const CLIENTE_DCR_MS = 30 * 24 * 60 * 60 * 1000;
const ULTIMO_USO_MS = 10 * 60 * 1000;
const CIMD_MAX_BYTES = 5 * 1024;
const CIMD_TIMEOUT_MS = 3000;
const CIMD_CACHE_MAX_MS = 24 * 60 * 60 * 1000;

/** Redirects aceitos além do loopback (pedido do dono, 08/12/2026; Meta Muse em 10/12/2026). */
const REDIRECTS_FIXOS = new Set([
  'https://claude.ai/api/mcp/auth_callback',
  'https://chatgpt.com/connector_platform_oauth_redirect',
  'https://agent.meta.ai/api/hatch/oauth/callback',
]);

export interface Dependencias {
  db: Firestore;
  config: Configuracao;
  /** Chave do HMAC dos tokens: Secret Manager em produção, variável de ambiente no emulador. */
  chave: string;
  agora?: () => number;
  /** Valida o ID token do Firebase (com checagem de revogação) e devolve a conta. */
  verificarIdToken: (idToken: string) => Promise<{ uid: string }>;
  /** Busca o documento CIMD. O padrão é `buscarCimdSeguro`; o teste troca por um falso. */
  buscarCimd?: (url: string) => Promise<unknown>;
}

export class ErroOAuth extends Error {
  constructor(public status: number, public codigo: string, descricao: string) {
    super(descricao);
  }
}

export interface Cliente {
  clientId: string;
  nome: string;
  icone: string | null;
  redirectUris: string[];
  /** CIMD prova o domínio do cliente; DCR não prova nada e leva o selo "não verificado". */
  verificado: boolean;
}

/* ---------- tokens ---------- */

export function aleatorio(prefixo: string) {
  return prefixo + randomBytes(32).toString('base64url');
}

export function hmac(chave: string, valor: string) {
  return createHmac('sha256', chave).update(valor).digest('base64url');
}

export function desafioS256(verificador: string) {
  return createHash('sha256').update(verificador).digest('base64url');
}

const agoraDe = (deps: Dependencias) => (deps.agora ?? Date.now)();

function ms(valor: unknown): number {
  if (typeof valor === 'number') return valor;
  if (valor instanceof Date) return valor.getTime();
  if (valor && typeof (valor as { toMillis?: unknown }).toMillis === 'function') return (valor as { toMillis(): number }).toMillis();
  return 0;
}

/* ---------- redirect_uri ---------- */

export function ehLoopback(url: URL) {
  return url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
}

/** Política P3: qualquer cliente, mas o retorno só para a lista conhecida ou loopback (RFC 8252). */
export function redirectPermitido(uri: string) {
  try {
    const url = new URL(uri);
    if (url.hash || url.username || url.password) return false;
    return REDIRECTS_FIXOS.has(uri) || ehLoopback(url);
  } catch {
    return false;
  }
}

/** O redirect do pedido precisa bater com um registrado; no loopback a porta não conta. */
export function redirectBate(pedido: string, registrados: string[]) {
  if (registrados.includes(pedido)) return true;
  let url: URL;
  try { url = new URL(pedido); } catch { return false; }
  if (!ehLoopback(url)) return false;
  return registrados.some((r) => {
    try {
      const reg = new URL(r);
      return ehLoopback(reg) && reg.hostname === url.hostname && reg.pathname === url.pathname && reg.search === url.search;
    } catch { return false; }
  });
}

/* ---------- CIMD com proteção de SSRF ---------- */

/** Endereço IPv6 em 16 bytes; aceita '::', zona e IPv4 embutido no fim. */
function bytesIpv6(ip: string): number[] | null {
  let texto = ip.toLowerCase().split('%')[0];
  const v4 = /(\d+\.\d+\.\d+\.\d+)$/.exec(texto);
  if (v4) {
    const p = v4[1].split('.').map(Number);
    texto = texto.slice(0, -v4[1].length) + ((p[0] << 8) | p[1]).toString(16) + ':' + ((p[2] << 8) | p[3]).toString(16);
  }
  const [esq, dir] = texto.split('::');
  const a = esq ? esq.split(':') : [];
  const b = dir !== undefined ? (dir ? dir.split(':') : []) : [];
  const grupos = dir !== undefined ? [...a, ...Array(8 - a.length - b.length).fill('0'), ...b] : a;
  if (grupos.length !== 8) return null;
  const bytes: number[] = [];
  for (const g of grupos) {
    const n = parseInt(g, 16);
    if (Number.isNaN(n)) return null;
    bytes.push(n >> 8, n & 255);
  }
  return bytes;
}

function ipv4Privado([a, b, c]: number[]) {
  return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || (a === 192 && b === 0 && c === 0)
    || (a === 198 && (b === 18 || b === 19));
}

/**
 * Endereço que o CIMD não pode alcançar: privado, loopback, link-local, CGNAT, multicast, 192.0.0.0/24,
 * 198.18.0.0/15 e, no IPv6, os prefixos que embutem um IPv4 (mapeado ::ffff:0:0/96 em qualquer grafia,
 * compatível ::/96, NAT64 64:ff9b::/96 e 6to4 2002::/16), além de ::, ::1, fc00::/7 e fe80::/10.
 */
export function ipPrivado(ip: string): boolean {
  if (isIP(ip) === 4) return ipv4Privado(ip.split('.').map(Number));
  const b = bytesIpv6(ip);
  if (!b) return true;
  const zeros = (ate: number) => b.slice(0, ate).every((x) => x === 0);
  if (zeros(10) && b[10] === 0xff && b[11] === 0xff) return ipv4Privado(b.slice(12));
  if (zeros(12)) return true; // ::, ::1 e o IPv4 compatível, obsoleto
  if (b[0] === 0x00 && b[1] === 0x64 && b[2] === 0xff && b[3] === 0x9b) return true;
  if (b[0] === 0x20 && b[1] === 0x02) return true;
  return (b[0] & 0xfe) === 0xfc || (b[0] === 0xfe && (b[1] & 0xc0) === 0x80) || b[0] === 0xff;
}

const cacheCimd = new Map<string, { doc: unknown; ate: number }>();

/**
 * Resolve o nome e só devolve endereço público. Entra como `lookup` do https.request: a conexão abre
 * no IP que acabou de ser validado, então o DNS não tem como trocar o destino entre a checagem e o
 * acesso (DNS rebinding). Host e SNI continuam o nome original.
 */
export function lookupValidado(nome: string, opcoes: { all?: boolean } | null | undefined, devolver: (erro: Error | null, endereco: unknown, familia?: number) => void) {
  // Com autoSelectFamily (padrão no Node 20+), a conexão pede `all: true` e espera a lista inteira.
  const querTodos = typeof opcoes === 'object' && opcoes?.all === true;
  lookup(nome, { all: true }).then((enderecos) => {
    if (!enderecos.length || enderecos.some((e) => ipPrivado(e.address))) {
      devolver(new Error('O documento do cliente aponta para um endereço interno.'), querTodos ? [] : '', 0);
      return;
    }
    if (querTodos) devolver(null, enderecos);
    else devolver(null, enderecos[0].address, enderecos[0].family);
  }, (erro: Error) => devolver(erro, querTodos ? [] : '', 0));
}

/** Só https na porta padrão, nenhum endereço resolvido pode ser privado, até 5 KB, 3 s, sem seguir redirect. */
export async function buscarCimdSeguro(endereco: string): Promise<unknown> {
  const url = new URL(endereco);
  if (url.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443')) {
    throw new Error('O documento do cliente precisa estar em https.');
  }
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (isIP(host) && ipPrivado(host)) throw new Error('O documento do cliente aponta para um endereço interno.');
  if (!isIP(host)) {
    // Recusa cedo, sem abrir conexão; o lookup da conexão valida de novo.
    const enderecos = await lookup(host, { all: true });
    if (!enderecos.length || enderecos.some((e) => ipPrivado(e.address))) throw new Error('O documento do cliente aponta para um endereço interno.');
  }

  const guardado = cacheCimd.get(endereco);
  if (guardado && guardado.ate > Date.now()) return guardado.doc;

  const { corpo, cacheControl } = await new Promise<{ corpo: string; cacheControl: string }>((resolver, rejeitar) => {
    const pedido = httpsRequest(url, { method: 'GET', headers: { Accept: 'application/json' }, lookup: lookupValidado as never, timeout: CIMD_TIMEOUT_MS }, (resposta) => {
      if (resposta.statusCode !== 200) { resposta.resume(); rejeitar(new Error(`O documento do cliente respondeu ${resposta.statusCode}.`)); return; }
      const partes: Buffer[] = [];
      let total = 0;
      resposta.on('data', (parte: Buffer) => {
        total += parte.byteLength;
        if (total > CIMD_MAX_BYTES) { pedido.destroy(); rejeitar(new Error('O documento do cliente passa de 5 KB.')); return; }
        partes.push(parte);
      });
      resposta.on('end', () => resolver({ corpo: Buffer.concat(partes).toString('utf8'), cacheControl: String(resposta.headers['cache-control'] ?? '') }));
      resposta.on('error', rejeitar);
    });
    pedido.on('timeout', () => pedido.destroy(new Error('O documento do cliente demorou mais de 3 s.')));
    pedido.on('error', rejeitar);
    pedido.end();
  });
  const doc = JSON.parse(corpo);
  const maxAge = Number(/max-age=(\d+)/.exec(cacheControl)?.[1] ?? 3600) * 1000;
  cacheCimd.set(endereco, { doc, ate: Date.now() + Math.min(maxAge, CIMD_CACHE_MAX_MS) });
  return doc;
}

function textoCurto(valor: unknown, max: number) {
  return typeof valor === 'string' && valor.trim() ? valor.trim().slice(0, max) : null;
}

export async function resolverCliente(deps: Dependencias, clientId: string): Promise<Cliente> {
  if (!clientId) throw new ErroOAuth(400, 'invalid_client', 'Falta o client_id.');
  if (clientId.startsWith('https://')) {
    let doc: Record<string, unknown>;
    try {
      doc = (await (deps.buscarCimd ?? buscarCimdSeguro)(clientId)) as Record<string, unknown>;
    } catch (erro) {
      throw new ErroOAuth(400, 'invalid_client', `Não foi possível ler o documento do cliente: ${(erro as Error).message}`);
    }
    if (!doc || doc.client_id !== clientId) throw new ErroOAuth(400, 'invalid_client', 'O client_id do documento não é o endereço dele.');
    const uris = Array.isArray(doc.redirect_uris) ? doc.redirect_uris.filter((u): u is string => typeof u === 'string') : [];
    const logo = textoCurto(doc.logo_uri, 500);
    return {
      clientId,
      nome: textoCurto(doc.client_name, 80) ?? new URL(clientId).hostname,
      icone: logo?.startsWith('https://') ? logo : null,
      redirectUris: uris,
      verificado: true,
    };
  }
  const snap = await deps.db.collection('mcp_clientes').doc(clientId).get();
  const dados = snap.data();
  if (!dados || ms(dados.expiraEm) < agoraDe(deps)) throw new ErroOAuth(400, 'invalid_client', 'Cliente desconhecido. Registre de novo.');
  return { clientId, nome: dados.nome, icone: null, redirectUris: dados.redirectUris ?? [], verificado: false };
}

/* ---------- registro dinâmico (RFC 7591) ---------- */

export async function registrar(deps: Dependencias, corpo: Record<string, unknown>) {
  const uris = Array.isArray(corpo.redirect_uris) ? corpo.redirect_uris.filter((u): u is string => typeof u === 'string') : [];
  if (!uris.length || uris.length > 10) throw new ErroOAuth(400, 'invalid_redirect_uri', 'Informe de 1 a 10 redirect_uris.');
  const recusado = uris.find((u) => !redirectPermitido(u));
  if (recusado) throw new ErroOAuth(400, 'invalid_redirect_uri', `Endereço de retorno não aceito: ${recusado}`);
  const agora = agoraDe(deps);
  const clientId = aleatorio('dcr_').slice(0, 36);
  const nome = textoCurto(corpo.client_name, 80) ?? 'Cliente sem nome';
  await deps.db.collection('mcp_clientes').doc(clientId).set({
    nome, redirectUris: uris, criadoEm: new Date(agora), expiraEm: new Date(agora + CLIENTE_DCR_MS),
  });
  return {
    client_id: clientId,
    client_id_issued_at: Math.floor(agora / 1000),
    client_name: nome,
    redirect_uris: uris,
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    token_endpoint_auth_method: 'none',
  };
}

/* ---------- authorize ---------- */

export type ResultadoAutorizar =
  | { tipo: 'consentimento'; pedidoId: string }
  | { tipo: 'erro-na-tela'; codigo: string }
  | { tipo: 'redirecionar'; url: string };

function urlRetorno(deps: Dependencias, redirectUri: string, params: Record<string, string | undefined>) {
  const url = new URL(redirectUri);
  for (const [k, v] of Object.entries({ ...params, iss: enderecos(deps.config).issuer })) if (v !== undefined) url.searchParams.set(k, v);
  return url.toString();
}

export async function autorizar(deps: Dependencias, p: URLSearchParams): Promise<ResultadoAutorizar> {
  const clientId = p.get('client_id') ?? '';
  const redirectUri = p.get('redirect_uri') ?? '';
  let cliente: Cliente;
  try {
    cliente = await resolverCliente(deps, clientId);
  } catch {
    return { tipo: 'erro-na-tela', codigo: 'cliente' };
  }
  // Cliente ou retorno inválido para na tela: redirecionar aqui seria um redirect aberto.
  if (!redirectPermitido(redirectUri) || !redirectBate(redirectUri, cliente.redirectUris)) return { tipo: 'erro-na-tela', codigo: 'retorno' };

  const state = p.get('state') ?? undefined;
  const falha = (error: string, descricao: string) =>
    ({ tipo: 'redirecionar', url: urlRetorno(deps, redirectUri, { error, error_description: descricao, state }) }) as const;
  if (p.get('response_type') !== 'code') return falha('unsupported_response_type', 'Só response_type=code.');
  const desafio = p.get('code_challenge') ?? '';
  if (p.get('code_challenge_method') !== 'S256' || !/^[A-Za-z0-9_-]{43}$/.test(desafio)) return falha('invalid_request', 'PKCE S256 é obrigatório.');
  const recurso = enderecos(deps.config).recurso;
  const resource = p.get('resource');
  if (resource && resource.replace(/\/+$/, '') !== recurso) return falha('invalid_target', 'Este servidor só emite token para o próprio /mcp.');
  const escopos = (p.get('scope') ?? ESCOPO).split(' ').filter(Boolean);
  if (escopos.some((e) => e !== ESCOPO)) return falha('invalid_scope', `O único escopo é ${ESCOPO}.`);

  const pedidoId = randomBytes(18).toString('base64url');
  const agora = agoraDe(deps);
  await deps.db.collection('mcp_pedidos').doc(pedidoId).set({
    clientId, clienteNome: cliente.nome, clienteIcone: cliente.icone, verificado: cliente.verificado,
    redirectUri, state: state ?? null, desafio, resource: recurso, escopo: ESCOPO,
    criadoEm: new Date(agora), expiraEm: new Date(agora + PEDIDO_MS),
  });
  return { tipo: 'consentimento', pedidoId };
}

async function lerPedido(deps: Dependencias, pedidoId: string) {
  if (!pedidoId) throw new ErroOAuth(400, 'invalid_request', 'Pedido ausente.');
  const ref = deps.db.collection('mcp_pedidos').doc(pedidoId);
  const dados = (await ref.get()).data();
  if (!dados || ms(dados.expiraEm) < agoraDe(deps)) throw new ErroOAuth(404, 'invalid_request', 'O pedido expirou. Volte ao aplicativo de IA e conecte de novo.');
  return { ref, dados };
}

function conexoesDe(deps: Dependencias, uid: string) {
  return deps.db.collection('usuarios').doc(uid).collection('conexoes_ia');
}

async function conexaoAtiva(deps: Dependencias, uid: string, clientId: string) {
  const snap = await conexoesDe(deps, uid).where('clienteId', '==', clientId).limit(5).get();
  return snap.docs.find((d) => !d.get('revogadaEm')) ?? null;
}

/** O que a página de consentimento mostra. `lembrado` (P9) só vem quando a conta já foi validada. */
export async function descreverPedido(deps: Dependencias, pedidoId: string, idToken: string | null) {
  const { dados } = await lerPedido(deps, pedidoId);
  let lembrado = false;
  if (idToken) {
    const { uid } = await deps.verificarIdToken(idToken).catch(() => ({ uid: '' }));
    const conexao = uid ? await conexaoAtiva(deps, uid, dados.clientId) : null;
    // P9 com trava: só lembra se volta para o mesmo endereço já aprovado, e nunca no loopback,
    // onde qualquer programa da máquina pode ouvir a porta.
    lembrado = Boolean(conexao && conexao.get('ultimoRetorno') === dados.redirectUri && !ehLoopback(new URL(dados.redirectUri)));
  }
  return {
    cliente: {
      nome: dados.clienteNome,
      icone: dados.verificado ? dados.clienteIcone : null,
      verificado: dados.verificado,
      // CIMD: o domínio do client_id é o que o documento prova; o nome sozinho pode enganar.
      dominio: dados.clientId.startsWith('https://') ? new URL(dados.clientId).host : null,
    },
    hostRetorno: new URL(dados.redirectUri).host,
    lembrado,
  };
}

/** Permitir ou Cancelar. Devolve a URL para onde a página navega. */
export async function decidir(deps: Dependencias, pedidoId: string, permitir: boolean, idToken: string | null) {
  const { ref, dados } = await lerPedido(deps, pedidoId);
  const state = dados.state ?? undefined;
  if (!permitir) {
    await ref.delete();
    return urlRetorno(deps, dados.redirectUri, { error: 'access_denied', error_description: 'A pessoa cancelou.', state });
  }
  if (!idToken) throw new ErroOAuth(401, 'login_required', 'Entre na conta para permitir.');
  let uid: string;
  try {
    ({ uid } = await deps.verificarIdToken(idToken));
  } catch {
    throw new ErroOAuth(401, 'login_required', 'A sessão expirou. Entre de novo.');
  }
  const agora = agoraDe(deps);
  const existente = await conexaoAtiva(deps, uid, dados.clientId);
  const conexaoRef = existente?.ref ?? conexoesDe(deps, uid).doc();
  const codigo = aleatorio('lmc_');
  await deps.db.runTransaction(async (tx) => {
    const pedido = await tx.get(ref);
    if (!pedido.exists) throw new ErroOAuth(409, 'invalid_request', 'Este pedido já foi usado.');
    tx.delete(ref);
    tx.set(conexaoRef, {
      clienteNome: dados.clienteNome, clienteId: dados.clientId, clienteIcone: dados.clienteIcone ?? null,
      ultimoRetorno: dados.redirectUri,
      ...(existente ? {} : { criadaEm: new Date(agora), ultimoUsoEm: new Date(agora), revogadaEm: null }),
    }, { merge: true });
    tx.set(deps.db.collection('mcp_codigos').doc(hmac(deps.chave, codigo)), {
      clientId: dados.clientId, redirectUri: dados.redirectUri, desafio: dados.desafio, resource: dados.resource,
      escopo: dados.escopo, uid, conexaoId: conexaoRef.id, usado: false, tokens: [],
      expiraEm: new Date(agora + CODIGO_MS),
    });
  });
  return urlRetorno(deps, dados.redirectUri, { code: codigo, state });
}

/* ---------- token ---------- */

interface DadosToken { uid: string; conexaoId: string; clientId: string; resource: string; escopo: string }

function emitir(deps: Dependencias, tx: Transaction, base: DadosToken) {
  const agora = agoraDe(deps);
  const acesso = aleatorio('lma_');
  const renovacao = aleatorio('lmr_');
  const tokens = deps.db.collection('mcp_tokens');
  const comum = { ...base, criadoEm: new Date(agora) };
  const hAcesso = hmac(deps.chave, acesso);
  const hRenovacao = hmac(deps.chave, renovacao);
  tx.set(tokens.doc(hAcesso), { ...comum, tipo: 'acesso', expiraEm: new Date(agora + ACESSO_MS) });
  tx.set(tokens.doc(hRenovacao), { ...comum, tipo: 'renovacao', expiraEm: new Date(agora + RENOVACAO_MS), usadoEm: null });
  return {
    hashes: [hAcesso, hRenovacao],
    corpo: { access_token: acesso, token_type: 'Bearer', expires_in: ACESSO_MS / 1000, refresh_token: renovacao, scope: base.escopo },
  };
}

/** Revoga a conexão inteira: marca `revogadaEm` e apaga os tokens dela. */
export async function revogarConexao(deps: Dependencias, uid: string, conexaoId: string) {
  await conexoesDe(deps, uid).doc(conexaoId).set({ revogadaEm: new Date(agoraDe(deps)) }, { merge: true });
  await apagarTokensDaConexao(deps, conexaoId, () => true);
}

/** Apaga em páginas de 300 pelo BulkWriter: uma conexão antiga pode ter mais tokens que um lote aceita. */
async function apagarTokensDaConexao(deps: Dependencias, conexaoId: string, apagar: (dados: FirebaseFirestore.DocumentData) => boolean) {
  const consulta = deps.db.collection('mcp_tokens').where('conexaoId', '==', conexaoId).orderBy('__name__').limit(300);
  const escritor = deps.db.bulkWriter();
  let pagina = await consulta.get();
  while (!pagina.empty) {
    pagina.docs.filter((d) => apagar(d.data())).forEach((d) => void escritor.delete(d.ref));
    if (pagina.size < 300) break;
    pagina = await consulta.startAfter(pagina.docs[pagina.docs.length - 1]).get();
  }
  await escritor.close();
}

/** Limpeza depois de girar: renovação já usada e vencida não serve nem para detectar reuso. */
async function limparRenovacoesVencidas(deps: Dependencias, conexaoId: string) {
  const agora = agoraDe(deps);
  await apagarTokensDaConexao(deps, conexaoId, (d) => (d.tipo === 'renovacao' && Boolean(d.usadoEm) && ms(d.expiraEm) < agora)
    || (d.tipo === 'acesso' && ms(d.expiraEm) < agora));
}

const invalidGrant = (descricao: string) => new ErroOAuth(400, 'invalid_grant', descricao);

export async function trocarToken(deps: Dependencias, p: URLSearchParams) {
  const clientId = p.get('client_id') ?? '';
  const tipo = p.get('grant_type');
  const agora = agoraDe(deps);

  if (tipo === 'authorization_code') {
    const codigo = p.get('code') ?? '';
    const verificador = p.get('code_verifier') ?? '';
    const ref = deps.db.collection('mcp_codigos').doc(hmac(deps.chave, codigo));
    let reuso: string[] | null = null;
    const resultado = await deps.db.runTransaction(async (tx) => {
      const dados = (await tx.get(ref)).data();
      if (!dados) throw invalidGrant('Código inválido.');
      if (dados.usado) { reuso = dados.tokens ?? []; return null; }
      if (ms(dados.expiraEm) < agora) throw invalidGrant('Código expirado.');
      if (dados.clientId !== clientId) throw invalidGrant('O código é de outro cliente.');
      if (dados.redirectUri !== p.get('redirect_uri')) throw invalidGrant('redirect_uri diferente do pedido.');
      const resource = p.get('resource');
      if (resource && resource.replace(/\/+$/, '') !== dados.resource) throw new ErroOAuth(400, 'invalid_target', 'resource diferente do pedido.');
      if (!/^[A-Za-z0-9._~-]{43,128}$/.test(verificador) || desafioS256(verificador) !== dados.desafio) throw invalidGrant('PKCE não confere.');
      const conexao = await tx.get(conexoesDe(deps, dados.uid).doc(dados.conexaoId));
      if (!conexao.exists || conexao.get('revogadaEm')) throw invalidGrant('A conexão foi desfeita.');
      const emitido = emitir(deps, tx, { uid: dados.uid, conexaoId: dados.conexaoId, clientId, resource: dados.resource, escopo: dados.escopo });
      tx.update(ref, { usado: true, tokens: emitido.hashes });
      return emitido.corpo;
    });
    if (reuso) {
      // Código reutilizado: os tokens que ele gerou deixam de valer (seção 2.5).
      const lote = deps.db.batch();
      (reuso as string[]).forEach((h) => lote.delete(deps.db.collection('mcp_tokens').doc(h)));
      await lote.commit();
      throw invalidGrant('Código já usado.');
    }
    return resultado!;
  }

  // Renovação rotativa sem tolerância: o token girado não tem janela de graça. Dois pedidos em
  // paralelo com o mesmo refresh (cliente com duas abas, retry depois de timeout) contam como
  // reuso e derrubam a conexão; a pessoa só precisa conectar de novo. Preferimos isso a aceitar
  // um token copiado durante uma janela.
  if (tipo === 'refresh_token') {
    const ref = deps.db.collection('mcp_tokens').doc(hmac(deps.chave, p.get('refresh_token') ?? ''));
    let reusado: { uid: string; conexaoId: string } | null = null;
    const resultado = await deps.db.runTransaction(async (tx) => {
      const dados = (await tx.get(ref)).data();
      if (!dados || dados.tipo !== 'renovacao') throw invalidGrant('Token de renovação inválido.');
      if (dados.usadoEm) { reusado = { uid: dados.uid, conexaoId: dados.conexaoId }; return null; }
      if (ms(dados.expiraEm) < agora) throw invalidGrant('Token de renovação expirado.');
      if (dados.clientId !== clientId) throw invalidGrant('O token é de outro cliente.');
      const conexao = await tx.get(conexoesDe(deps, dados.uid).doc(dados.conexaoId));
      if (!conexao.exists || conexao.get('revogadaEm')) throw invalidGrant('A conexão foi desfeita.');
      tx.update(ref, { usadoEm: new Date(agora) });
      return emitir(deps, tx, { uid: dados.uid, conexaoId: dados.conexaoId, clientId, resource: dados.resource, escopo: dados.escopo }).corpo;
    });
    if (resultado) {
      const { conexaoId } = (await ref.get()).data() ?? {};
      if (conexaoId) await limparRenovacoesVencidas(deps, conexaoId).catch(() => undefined);
    }
    if (reusado) {
      // Renovação que já girou voltou: alguém copiou o token. Cai a conexão inteira (OAuth 2.1).
      const { uid, conexaoId } = reusado as { uid: string; conexaoId: string };
      await revogarConexao(deps, uid, conexaoId);
      throw invalidGrant('Token de renovação reutilizado. A conexão foi desfeita.');
    }
    return resultado!;
  }

  throw new ErroOAuth(400, 'unsupported_grant_type', 'Use authorization_code ou refresh_token.');
}

/** RFC 7009: responde 200 mesmo para token desconhecido. Renovação derruba a conexão. */
export async function revogar(deps: Dependencias, token: string) {
  const ref = deps.db.collection('mcp_tokens').doc(hmac(deps.chave, token));
  const dados = (await ref.get()).data();
  if (!dados) return;
  if (dados.tipo === 'renovacao') {
    await revogarConexao(deps, dados.uid, dados.conexaoId);
    await conexoesDe(deps, dados.uid).doc(dados.conexaoId).delete();
  } else {
    await ref.delete();
  }
}

/* ---------- validação em /mcp (seção 2.6) ---------- */

export async function validarAcesso(deps: Dependencias, token: string): Promise<{ uid: string; conexaoId: string } | null> {
  if (!token.startsWith('lma_')) return null;
  const dados = (await deps.db.collection('mcp_tokens').doc(hmac(deps.chave, token)).get()).data();
  const agora = agoraDe(deps);
  if (!dados || dados.tipo !== 'acesso' || ms(dados.expiraEm) < agora) return null;
  if (dados.resource !== enderecos(deps.config).recurso) return null;
  const conexaoRef = conexoesDe(deps, dados.uid).doc(dados.conexaoId);
  const conexao = await conexaoRef.get();
  if (!conexao.exists || conexao.get('revogadaEm')) return null;
  if (agora - ms(conexao.get('ultimoUsoEm')) > ULTIMO_USO_MS) {
    await conexaoRef.update({ ultimoUsoEm: new Date(agora) }).catch(() => undefined);
  }
  return { uid: dados.uid, conexaoId: dados.conexaoId };
}
