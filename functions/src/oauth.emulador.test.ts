// @vitest-environment node
/**
 * Fatias 5 e 6 do docs/plano-mcp-nuvem.md contra os emuladores de Firestore e Auth.
 *
 * O cliente é o `@modelcontextprotocol/client` 2.4.0 de verdade: descobre a metadata, registra
 * (DCR ou CIMD), monta o authorize com PKCE S256 e troca o código. A pessoa é uma conta do
 * emulador de Auth que entra com e-mail e senha e aprova o pedido como a página /app/autorizar faz.
 * O `fetch` do cliente cai direto em `tratar`, o mesmo código que o `onRequest` chama.
 */
import { Client, StreamableHTTPClientTransport, type OAuthClientProvider } from '@modelcontextprotocol/client';
import { deleteApp, initializeApp, type App } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { criarLimites, ipDoPedido, Limitador, tratar, type Limites } from './http';
import { buscarCimdSeguro, desafioS256, ipPrivado, lookupValidado, type Dependencias } from './oauth';

const EMULADOR = process.env.FIRESTORE_EMULATOR_HOST && process.env.FIREBASE_AUTH_EMULATOR_HOST;
const ORIGEM = 'https://lembretes-mayccoisa.web.app';
const RECURSO = `${ORIGEM}/mcp`;
const CIMD_URL = 'https://cliente.exemplo/oauth/cimd.json';
const RETORNO = 'http://127.0.0.1:33418/callback';

let app: App;
let db: Firestore;
let deps: Dependencias;
let limites: Limites;
const cimd: Record<string, unknown> = {};

const chamar = (caminho: string, init: RequestInit = {}) => tratar(new Request(ORIGEM + caminho, init), deps, limites, '127.0.0.1');
const fetchLocal = async (entrada: string | URL | Request, init?: RequestInit) => {
  const req = new Request(entrada, init);
  if (!req.url.startsWith(ORIGEM)) throw new Error(`fora do servidor: ${req.url}`);
  return tratar(req, deps, limites, '127.0.0.1');
};

const RODADA = Date.now().toString(36);

/** E-mail com a rodada: o emulador pode estar de pé desde a rodada anterior. */
async function entrarNoEmulador(base: string) {
  const email = base.replace('@', `+${RODADA}@`);
  await getAuth().createUser({ email, password: 'senha-de-teste' }).catch(() => undefined);
  const r = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'senha-de-teste', returnSecureToken: true }),
  });
  const corpo = (await r.json()) as { idToken: string; localId: string };
  return { idToken: corpo.idToken, uid: corpo.localId };
}

/** O que a página /app/autorizar faz: lê o pedido do Location e aprova com o ID token. */
async function consentir(urlAutorizar: string, idToken: string, permitir = true) {
  const r = await fetchLocal(urlAutorizar);
  expect(r.status).toBe(302);
  const destino = new URL(r.headers.get('location')!);
  if (destino.origin !== ORIGEM) return { retorno: destino };
  const pedido = destino.searchParams.get('pedido');
  if (!pedido) return { erroNaTela: destino.searchParams.get('erro'), destino };
  const desc = (await (await chamar(`/oauth/pedido?id=${pedido}`, { headers: { Authorization: `Bearer ${idToken}` } })).json()) as Record<string, unknown>;
  const ap = await chamar('/oauth/aprovar', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
    body: JSON.stringify({ pedido, permitir }),
  });
  const { redirecionar } = (await ap.json()) as { redirecionar: string };
  return { desc, retorno: new URL(redirecionar) };
}

function provedor(opcoes: { cimd?: boolean }) {
  const guardado: { cliente?: unknown; tokens?: unknown; verificador?: string; autorizar?: URL } = {};
  const p: OAuthClientProvider = {
    get redirectUrl() { return RETORNO; },
    ...(opcoes.cimd ? { clientMetadataUrl: CIMD_URL } : {}),
    get clientMetadata() {
      return { client_name: 'Cliente de teste', redirect_uris: [RETORNO], grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none' };
    },
    clientInformation: () => guardado.cliente as never,
    saveClientInformation: (c) => { guardado.cliente = c; },
    tokens: () => guardado.tokens as never,
    saveTokens: (t) => { guardado.tokens = t; },
    redirectToAuthorization: (url) => { guardado.autorizar = url; },
    saveCodeVerifier: (v) => { guardado.verificador = v; },
    codeVerifier: () => guardado.verificador!,
  };
  return { p, guardado };
}

async function conectar(p: OAuthClientProvider) {
  const transporte = new StreamableHTTPClientTransport(new URL(RECURSO), { authProvider: p, fetch: fetchLocal as never });
  const cliente = new Client({ name: 'teste', version: '1.0.0' });
  await cliente.connect(transporte);
  return { cliente, transporte };
}

/** Fluxo inteiro pelo SDK: 401, descoberta, registro, authorize, consentimento, troca do código. */
async function fluxoCompleto(opcoes: { cimd?: boolean }, idToken: string) {
  const { p, guardado } = provedor(opcoes);
  await expect(conectar(p)).rejects.toThrow();
  expect(guardado.autorizar?.searchParams.get('code_challenge_method')).toBe('S256');
  const { desc, retorno } = await consentir(guardado.autorizar!.toString(), idToken);
  expect(retorno!.searchParams.get('iss')).toBe(ORIGEM);
  expect(retorno!.searchParams.get('state')).toBe(guardado.autorizar!.searchParams.get('state'));
  const transporte = new StreamableHTTPClientTransport(new URL(RECURSO), { authProvider: p, fetch: fetchLocal as never });
  await transporte.finishAuth(retorno!.searchParams);
  return { p, guardado, desc };
}

const tokensDe = (g: { tokens?: unknown }) => g.tokens as { access_token: string; refresh_token: string };
const chamarMcp = (token: string, corpo: unknown, extra: Record<string, string> = {}) => chamar('/mcp', {
  method: 'POST',
  headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', 'Mcp-Protocol-Version': '2025-06-18', ...extra },
  body: JSON.stringify(corpo),
});
const form = (dados: Record<string, string>) => ({ method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(dados).toString() });

describe.skipIf(!EMULADOR)('servidor de autorização e /mcp autenticado (emulador)', () => {
  beforeAll(() => {
    app = initializeApp({ projectId: 'demo-lembretes' }, `oauth-${Date.now()}`);
    db = getFirestore(app);
    initializeApp({ projectId: 'demo-lembretes' });
    deps = {
      db,
      config: { origem: ORIGEM },
      chave: process.env.MCP_HMAC_CHAVE_TESTE ?? 'chave-de-teste-do-emulador',
      verificarIdToken: (t) => getAuth().verifyIdToken(t, true),
      buscarCimd: async (url) => cimd[url] ?? Promise.reject(new Error('sem documento')),
    };
    limites = criarLimites(10_000);
    cimd[CIMD_URL] = { client_id: CIMD_URL, client_name: 'Claude', redirect_uris: [RETORNO], token_endpoint_auth_method: 'none' };
  });
  afterAll(async () => { await deleteApp(app); });

  it('fluxo DCR ponta a ponta: tools/list, escrita, leitura, renovação, reuso derruba e revogação dá 401', async () => {
    const { idToken, uid } = await entrarNoEmulador('dcr@lembretes.test');
    const { p, guardado, desc } = await fluxoCompleto({}, idToken);
    expect(desc).toMatchObject({ cliente: { nome: 'Cliente de teste', verificado: false }, hostRetorno: '127.0.0.1:33418', lembrado: false });

    const { cliente } = await conectar(p);
    const { tools } = await cliente.listTools();
    expect(tools.map((t) => t.name)).toContain('criar_ou_atualizar_laco');
    const escrita = await cliente.callTool({ name: 'criar_ou_atualizar_laco', arguments: { texto: 'Comprar pão pelo MCP' } });
    expect(escrita.isError).toBeFalsy();
    const gravados = await db.collection('usuarios').doc(uid).collection('lembretes').get();
    expect(gravados.docs.some((d) => JSON.stringify(d.data()).includes('Comprar pão pelo MCP'))).toBe(true);
    const conexoes = await db.collection('usuarios').doc(uid).collection('conexoes_ia').get();
    expect(conexoes.size).toBe(1);
    expect(conexoes.docs[0].data()).toMatchObject({ clienteNome: 'Cliente de teste', revogadaEm: null });

    // Renovação gira: o par novo vale, o refresh antigo vira usado.
    const antigo = tokensDe(guardado);
    const clientId = (guardado.cliente as { client_id: string }).client_id;
    const r1 = await chamar('/oauth/token', form({ grant_type: 'refresh_token', refresh_token: antigo.refresh_token, client_id: clientId }));
    expect(r1.status).toBe(200);
    const novo = (await r1.json()) as { access_token: string; refresh_token: string; expires_in: number };
    expect(novo.expires_in).toBe(3600);
    expect((await chamarMcp(novo.access_token, { jsonrpc: '2.0', id: 1, method: 'tools/list' })).status).toBe(200);

    // O refresh antigo voltou: a conexão inteira cai, inclusive o acesso novo.
    const r2 = await chamar('/oauth/token', form({ grant_type: 'refresh_token', refresh_token: antigo.refresh_token, client_id: clientId }));
    expect((await r2.json()) as object).toMatchObject({ error: 'invalid_grant' });
    const depois = await chamarMcp(novo.access_token, { jsonrpc: '2.0', id: 2, method: 'tools/list' });
    expect(depois.status).toBe(401);
    expect(depois.headers.get('www-authenticate')).toContain('error="invalid_token"');
    const r3 = await chamar('/oauth/token', form({ grant_type: 'refresh_token', refresh_token: novo.refresh_token, client_id: clientId }));
    expect(r3.status).toBe(400);
  });

  it('CIMD, consentimento lembrado (P9), revogação pelo /oauth/revoke e Desconectar dão 401', async () => {
    const { idToken, uid } = await entrarNoEmulador('cimd@lembretes.test');
    const primeiro = await fluxoCompleto({ cimd: true }, idToken);
    expect(primeiro.desc).toMatchObject({ cliente: { nome: 'Claude', verificado: true, dominio: 'cliente.exemplo' }, lembrado: false });
    // Loopback nunca é lembrado: qualquer programa da máquina pode ouvir a porta.
    const segundo = await fluxoCompleto({ cimd: true }, idToken);
    expect(segundo.desc).toMatchObject({ lembrado: false });
    // Mesma conexão reaproveitada: a tela lista um item por cliente.
    expect((await db.collection('usuarios').doc(uid).collection('conexoes_ia').get()).size).toBe(1);

    const t = tokensDe(segundo.guardado);
    expect((await chamarMcp(t.access_token, { jsonrpc: '2.0', id: 1, method: 'tools/list' })).status).toBe(200);
    expect((await chamar('/oauth/revoke', form({ token: t.refresh_token }))).status).toBe(200);
    expect((await chamarMcp(t.access_token, { jsonrpc: '2.0', id: 2, method: 'tools/list' })).status).toBe(401);

    // Desconectar pela tela = apagar o documento da conexão.
    const terceiro = await fluxoCompleto({ cimd: true }, idToken);
    const acesso = tokensDe(terceiro.guardado).access_token;
    expect((await chamarMcp(acesso, { jsonrpc: '2.0', id: 3, method: 'tools/list' })).status).toBe(200);
    const conexoes = await db.collection('usuarios').doc(uid).collection('conexoes_ia').get();
    await Promise.all(conexoes.docs.map((d) => d.ref.delete()));
    expect((await chamarMcp(acesso, { jsonrpc: '2.0', id: 4, method: 'tools/list' })).status).toBe(401);
  });

  it('conta Google do emulador de Auth aprova o pedido como a de senha', async () => {
    const jwt = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const falso = `${jwt({ alg: 'none' })}.${jwt({ sub: `g-${RODADA}`, email: `google+${RODADA}@lembretes.test`, email_verified: true })}.`;
    const r = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=demo`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requestUri: 'http://localhost', postBody: `id_token=${falso}&providerId=google.com`, returnSecureToken: true }),
    });
    const { idToken } = (await r.json()) as { idToken: string };
    expect((await getAuth().verifyIdToken(idToken)).firebase.sign_in_provider).toBe('google.com');
    const { guardado } = await fluxoCompleto({ cimd: true }, idToken);
    expect(tokensDe(guardado).access_token).toMatch(/^lma_/);
  });

  it('lookup da conexão do CIMD recusa nome que resolve para endereço interno', async () => {
    const erro = await new Promise<Error | null>((ok) => lookupValidado('localhost', {}, (e) => ok(e)));
    expect(erro?.message).toMatch(/interno/);
  });

  it('lookup da conexão devolve a lista quando o Node pede all: true (autoSelectFamily)', async () => {
    const todos = await new Promise<unknown>((ok) => lookupValidado('localhost', { all: true }, (_e, enderecos) => ok(enderecos)));
    expect(Array.isArray(todos)).toBe(true);
    const publico = await new Promise<unknown>((ok, falhou) => lookupValidado('dns.google', { all: true }, (e, enderecos) => (e ? falhou(e) : ok(enderecos))));
    expect(Array.isArray(publico) && (publico as { address: string }[])[0].address).toBeTruthy();
  });

  it('P9 lembra só o mesmo retorno já aprovado e fora do loopback', async () => {
    const { idToken } = await entrarNoEmulador('p9@lembretes.test');
    const web = 'https://web.exemplo/cimd.json';
    cimd[web] = { client_id: web, client_name: 'Claude web', logo_uri: 'https://web.exemplo/logo.png', redirect_uris: ['https://claude.ai/api/mcp/auth_callback', 'https://chatgpt.com/connector_platform_oauth_redirect'] };
    const pedir = (redirect: string) => consentir(`${ORIGEM}/oauth/authorize?${new URLSearchParams({ response_type: 'code', client_id: web, redirect_uri: redirect, code_challenge: desafioS256('w'.repeat(50)), code_challenge_method: 'S256' })}`, idToken);
    const a = await pedir('https://claude.ai/api/mcp/auth_callback');
    expect(a.desc).toMatchObject({ lembrado: false, cliente: { icone: 'https://web.exemplo/logo.png', dominio: 'web.exemplo' } });
    expect((await pedir('https://claude.ai/api/mcp/auth_callback')).desc).toMatchObject({ lembrado: true });
    expect((await pedir('https://chatgpt.com/connector_platform_oauth_redirect')).desc).toMatchObject({ lembrado: false });
  });

  describe('recusas', () => {
    const verificador = 'v'.repeat(50);
    let idToken: string;
    let clientId: string;

    async function pedirCodigo(extra: Record<string, string> = {}) {
      const p = new URLSearchParams({
        response_type: 'code', client_id: clientId, redirect_uri: RETORNO, state: 'xyz',
        code_challenge: desafioS256(verificador), code_challenge_method: 'S256', resource: RECURSO, scope: 'lembretes', ...extra,
      });
      return consentir(`${ORIGEM}/oauth/authorize?${p}`, idToken);
    }
    const trocar = (code: string, extra: Record<string, string> = {}) => chamar('/oauth/token', form({
      grant_type: 'authorization_code', code, code_verifier: verificador, redirect_uri: RETORNO, client_id: clientId, ...extra,
    }));

    beforeAll(async () => {
      ({ idToken } = await entrarNoEmulador('recusas@lembretes.test'));
      const r = await chamar('/oauth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ client_name: 'Recusas', redirect_uris: [RETORNO] }) });
      clientId = ((await r.json()) as { client_id: string }).client_id;
    });

    it('PKCE errado', async () => {
      const { retorno } = await pedirCodigo();
      const r = await trocar(retorno!.searchParams.get('code')!, { code_verifier: 'x'.repeat(50) });
      expect(await r.json()).toMatchObject({ error: 'invalid_grant' });
    });

    it('redirect_uri divergente: no authorize para na tela, na troca é invalid_grant', async () => {
      expect((await pedirCodigo({ redirect_uri: 'https://atacante.exemplo/cb' })).erroNaTela).toBe('retorno');
      const { retorno } = await pedirCodigo();
      const r = await trocar(retorno!.searchParams.get('code')!, { redirect_uri: 'http://127.0.0.1:9/outro' });
      expect(await r.json()).toMatchObject({ error: 'invalid_grant' });
    });

    it('loopback em outra porta passa', async () => {
      const outraPorta = 'http://127.0.0.1:55555/callback';
      const { retorno } = await pedirCodigo({ redirect_uri: outraPorta });
      expect(retorno!.origin).toBe('http://127.0.0.1:55555');
    });

    it('código reutilizado revoga os tokens que ele gerou', async () => {
      const { retorno } = await pedirCodigo();
      const code = retorno!.searchParams.get('code')!;
      const t = (await (await trocar(code)).json()) as { access_token: string };
      expect((await chamarMcp(t.access_token, { jsonrpc: '2.0', id: 1, method: 'tools/list' })).status).toBe(200);
      expect(await (await trocar(code)).json()).toMatchObject({ error: 'invalid_grant' });
      expect((await chamarMcp(t.access_token, { jsonrpc: '2.0', id: 2, method: 'tools/list' })).status).toBe(401);
    });

    it('resource diferente', async () => {
      const { retorno } = await pedirCodigo({ resource: 'https://outro.exemplo/mcp' });
      expect(retorno!.searchParams.get('error')).toBe('invalid_target');
      const ok = await pedirCodigo();
      const r = await trocar(ok.retorno!.searchParams.get('code')!, { resource: 'https://outro.exemplo/mcp' });
      expect(await r.json()).toMatchObject({ error: 'invalid_target' });
    });

    it('Cancelar devolve access_denied com state e iss', async () => {
      const p = new URLSearchParams({ response_type: 'code', client_id: clientId, redirect_uri: RETORNO, state: 'abc', code_challenge: desafioS256(verificador), code_challenge_method: 'S256' });
      const { retorno } = await consentir(`${ORIGEM}/oauth/authorize?${p}`, idToken, false);
      expect(Object.fromEntries(retorno!.searchParams)).toMatchObject({ error: 'access_denied', state: 'abc', iss: ORIGEM });
    });

    it('CIMD com client_id divergente para na tela', async () => {
      cimd['https://falso.exemplo/c.json'] = { client_id: 'https://outro.exemplo/c.json', client_name: 'Falso', redirect_uris: [RETORNO] };
      const p = new URLSearchParams({ response_type: 'code', client_id: 'https://falso.exemplo/c.json', redirect_uri: RETORNO, code_challenge: desafioS256(verificador), code_challenge_method: 'S256' });
      expect((await consentir(`${ORIGEM}/oauth/authorize?${p}`, idToken)).erroNaTela).toBe('cliente');
    });

    it('CIMD apontando para IP privado ou loopback é recusado antes de qualquer conexão', async () => {
      for (const url of ['https://127.0.0.1/c.json', 'https://10.1.2.3/c.json', 'https://192.168.0.1/c.json', 'https://[::1]/c.json', 'https://localhost/c.json', 'http://cliente.exemplo/c.json', 'https://cliente.exemplo:8443/c.json']) {
        await expect(buscarCimdSeguro(url), url).rejects.toThrow();
      }
    });

    it.each([
      '::ffff:7f00:1', '::ffff:a9fe:a9fe', '::ffff:127.0.0.1', '0:0:0:0:0:ffff:0a00:0001', '64:ff9b::7f00:1', '2002:7f00:1::',
      '192.0.0.8', '198.18.0.1', '198.19.255.255', '::', '::1', '::7f00:1', 'fd00::1', 'fe80::1', 'ff02::1', '100.64.0.1', '169.254.169.254',
    ])('ipPrivado recusa %s', (ip) => {
      expect(ipPrivado(ip)).toBe(true);
    });

    it.each(['8.8.8.8', '2606:4700:4700::1111', '::ffff:808:808', '198.20.0.1'])('ipPrivado aceita o público %s', (ip) => {
      expect(ipPrivado(ip)).toBe(false);
    });

    it('CIMD com endereço mapeado em hexa também é recusado', async () => {
      await expect(buscarCimdSeguro('https://[::ffff:7f00:1]/c.json')).rejects.toThrow(/interno/);
      await expect(buscarCimdSeguro('https://[64:ff9b::a9fe:a9fe]/c.json')).rejects.toThrow(/interno/);
    });

    it('limite por IP usa o último X-Forwarded-For e cobre pedido, aprovar e revoke', async () => {
      expect(ipDoPedido('1.1.1.1, 203.0.113.9', 'x')).toBe('203.0.113.9');
      expect(ipDoPedido(undefined, 'reserva')).toBe('reserva');
      const pequeno = criarLimites(2);
      const bater = (c: string, init: RequestInit = {}) => tratar(new Request(ORIGEM + c, init), deps, pequeno, '203.0.113.9');
      for (const c of ['/oauth/pedido?id=x', '/oauth/aprovar', '/oauth/revoke']) {
        const init = c === '/oauth/revoke' ? form({ token: 'x' }) : c === '/oauth/aprovar' ? { method: 'POST', body: '{}' } : {};
        await bater(c, init); await bater(c, init);
        expect((await bater(c, init)).status).toBe(429);
      }
      expect((await tratar(new Request(ORIGEM + '/oauth/revoke', form({ token: 'x' })), deps, pequeno, '198.51.100.1')).status).toBe(200);
    });

    it('corpo grande demais no token leva 413', async () => {
      const r = await chamar('/oauth/token', form({ grant_type: 'refresh_token', refresh_token: 'x'.repeat(20_000) }));
      expect(r.status).toBe(413);
    });

    it('DCR recusa redirect fora da lista', async () => {
      const r = await chamar('/oauth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ redirect_uris: ['https://atacante.exemplo/cb'] }) });
      expect(r.status).toBe(400);
    });
  });

  describe('/mcp: CORS, Origin e limite de leitura', () => {
    it('preflight devolve CORS e Origin estranho leva 403', async () => {
      const pre = await chamar('/mcp', { method: 'OPTIONS' });
      expect(pre.status).toBe(204);
      expect(pre.headers.get('access-control-allow-origin')).toBe('*');
      expect(pre.headers.get('access-control-allow-headers')).toContain('Authorization');
      const sem = await chamar('/mcp', { method: 'POST' });
      expect(sem.headers.get('access-control-expose-headers')).toContain('WWW-Authenticate');
      expect((await chamarMcp('lma_x', {}, { Origin: 'https://atacante.exemplo' })).status).toBe(403);
      expect((await chamarMcp('lma_x', {}, { Origin: 'https://claude.ai' })).status).toBe(401);
    });

    it('a 121ª leitura no minuto vira erro de ferramenta com a hora de liberar', async () => {
      const { idToken } = await entrarNoEmulador('limite@lembretes.test');
      const { guardado } = await fluxoCompleto({ cimd: true }, idToken);
      limites = { ...criarLimites(), leituraPorConta: new Limitador(2, 60_000) };
      const acesso = tokensDe(guardado).access_token;
      const ler = (id: number) => chamarMcp(acesso, { jsonrpc: '2.0', id, method: 'tools/call', params: { name: 'listar_tags', arguments: {} } });
      await ler(1);
      await ler(2);
      const bloqueada = (await (await ler(3)).json()) as { result: { isError: boolean; content: { text: string }[] } };
      expect(bloqueada.result.isError).toBe(true);
      expect(bloqueada.result.content[0].text).toMatch(/Tente de novo às \d\d:\d\d/);
      limites = criarLimites(10_000);
    });
  });
});
