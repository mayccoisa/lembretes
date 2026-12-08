/**
 * Roteamento puro da função `mcp` (fatia 1 do docs/plano-mcp-nuvem.md).
 *
 * Nada aqui fala com Firebase: entra método e caminho, sai status, cabeçalhos e corpo.
 * Por isso o mesmo módulo roda no vitest e dentro do `onRequest`.
 */

export const ESCOPO = 'lembretes'

export interface Configuracao {
  /** Origem pública servida pelo Hosting, sem barra no fim. */
  origem: string
}

export interface Pedido {
  metodo: string
  caminho: string
}

export interface Resposta {
  status: number
  cabecalhos: Record<string, string>
  corpo: string
}

export const CAMINHO_PRM = '/.well-known/oauth-protected-resource/mcp'
export const CAMINHO_PRM_RAIZ = '/.well-known/oauth-protected-resource'
export const CAMINHO_AS = '/.well-known/oauth-authorization-server'

export function enderecos(config: Configuracao) {
  const { origem } = config
  return {
    issuer: origem,
    recurso: `${origem}/mcp`,
    prm: `${origem}${CAMINHO_PRM}`,
    autorizar: `${origem}/oauth/authorize`,
    token: `${origem}/oauth/token`,
    revogar: `${origem}/oauth/revoke`,
    registrar: `${origem}/oauth/register`,
  }
}

/** RFC 9728: Protected Resource Metadata do endereço `/mcp`. */
export function metadadosRecurso(config: Configuracao) {
  const e = enderecos(config)
  return {
    resource: e.recurso,
    authorization_servers: [e.issuer],
    scopes_supported: [ESCOPO],
    bearer_methods_supported: ['header'],
    resource_name: 'Lembretes',
  }
}

/** RFC 8414: metadata do servidor de autorização próprio (decisão P1). */
export function metadadosAutorizacao(config: Configuracao) {
  const e = enderecos(config)
  return {
    issuer: e.issuer,
    authorization_endpoint: e.autorizar,
    token_endpoint: e.token,
    revocation_endpoint: e.revogar,
    registration_endpoint: e.registrar,
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none', 'client_secret_post', 'client_secret_basic'],
    client_id_metadata_document_supported: true,
    authorization_response_iss_parameter_supported: true,
    scopes_supported: [ESCOPO],
  }
}

const SEM_CACHE = { 'Cache-Control': 'no-store' }

function json(status: number, corpo: unknown, extra: Record<string, string> = {}): Resposta {
  return {
    status,
    cabecalhos: { ...SEM_CACHE, 'Content-Type': 'application/json; charset=utf-8', ...extra },
    corpo: JSON.stringify(corpo),
  }
}

function erroOAuth(status: number, codigo: string, descricao: string, extra: Record<string, string> = {}) {
  return json(status, { error: codigo, error_description: descricao }, extra)
}

/** Tira a barra final, menos da raiz, para `/mcp/` e `/mcp` caírem na mesma rota. */
function normalizar(caminho: string): string {
  const semConsulta = caminho.split('?')[0] || '/'
  return semConsulta.length > 1 ? semConsulta.replace(/\/+$/, '') : semConsulta
}

export function responder(pedido: Pedido, config: Configuracao): Resposta {
  const caminho = normalizar(pedido.caminho)
  const metodo = pedido.metodo.toUpperCase()

  // A mesma metadata também na raiz do .well-known: cliente que não acrescenta o caminho do recurso busca aqui.
  if (caminho === CAMINHO_PRM || caminho === CAMINHO_PRM_RAIZ) {
    if (metodo !== 'GET') return erroOAuth(405, 'invalid_request', 'Use GET.', { Allow: 'GET' })
    return json(200, metadadosRecurso(config))
  }

  if (caminho === CAMINHO_AS) {
    if (metodo !== 'GET') return erroOAuth(405, 'invalid_request', 'Use GET.', { Allow: 'GET' })
    return json(200, metadadosAutorizacao(config))
  }

  if (caminho === '/mcp') {
    // Transporte sem sessão e com resposta JSON: só POST (plano, seção 2.1).
    if (metodo !== 'POST') return erroOAuth(405, 'invalid_request', 'Este servidor só aceita POST.', { Allow: 'POST' })
    // Fatia 1: ainda não há validação de token, então toda chamada pede login.
    const e = enderecos(config)
    // Pedido sem credencial: sem código de erro no corpo nem no cabeçalho (RFC 6750, seção 3.1).
    return json(401, { error_description: 'Entre com a conta do Lembretes para usar este servidor.' }, {
      'WWW-Authenticate': `Bearer resource_metadata="${e.prm}", scope="${ESCOPO}"`,
    })
  }

  if (caminho.startsWith('/oauth/')) {
    return erroOAuth(501, 'temporarily_unavailable', 'A autorização ainda não está disponível.')
  }

  return erroOAuth(404, 'invalid_request', 'Endereço desconhecido.')
}
