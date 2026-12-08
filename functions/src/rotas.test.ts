import { describe, expect, it } from 'vitest'
import { CAMINHO_AS, CAMINHO_PRM, CAMINHO_PRM_RAIZ, responder } from './rotas'

const config = { origem: 'https://lembretes-mayccoisa.web.app' }

describe('função mcp · descoberta (fatia 1)', () => {
  it('POST /mcp sem token devolve 401 com resource_metadata e escopo', () => {
    const r = responder({ metodo: 'POST', caminho: '/mcp' }, config)
    expect(r.status).toBe(401)
    expect(r.cabecalhos['WWW-Authenticate']).toBe(
      'Bearer resource_metadata="https://lembretes-mayccoisa.web.app/.well-known/oauth-protected-resource/mcp", scope="lembretes"',
    )
    expect(r.cabecalhos['Cache-Control']).toBe('no-store')
    // Sem credencial não leva código de erro (RFC 6750, seção 3.1).
    expect(JSON.parse(r.corpo).error).toBeUndefined()
    expect(r.cabecalhos['WWW-Authenticate']).not.toContain('error=')
  })

  it('a metadata do recurso também responde na raiz do .well-known', () => {
    const raiz = responder({ metodo: 'GET', caminho: CAMINHO_PRM_RAIZ }, config)
    expect(raiz.status).toBe(200)
    expect(raiz.corpo).toBe(responder({ metodo: 'GET', caminho: CAMINHO_PRM }, config).corpo)
  })

  it('GET e DELETE em /mcp devolvem 405', () => {
    expect(responder({ metodo: 'GET', caminho: '/mcp' }, config).status).toBe(405)
    expect(responder({ metodo: 'DELETE', caminho: '/mcp/' }, config).status).toBe(405)
  })

  it('PRM aponta o recurso e o servidor de autorização', () => {
    const r = responder({ metodo: 'GET', caminho: CAMINHO_PRM }, config)
    expect(r.status).toBe(200)
    const corpo = JSON.parse(r.corpo)
    expect(corpo.resource).toBe('https://lembretes-mayccoisa.web.app/mcp')
    expect(corpo.authorization_servers).toEqual(['https://lembretes-mayccoisa.web.app'])
    expect(corpo.scopes_supported).toEqual(['lembretes'])
  })

  it('metadata do AS anuncia PKCE S256, CIMD e iss', () => {
    const corpo = JSON.parse(responder({ metodo: 'GET', caminho: CAMINHO_AS }, config).corpo)
    expect(corpo.issuer).toBe('https://lembretes-mayccoisa.web.app')
    expect(corpo.code_challenge_methods_supported).toEqual(['S256'])
    expect(corpo.client_id_metadata_document_supported).toBe(true)
    expect(corpo.authorization_response_iss_parameter_supported).toBe(true)
    expect(corpo.token_endpoint).toBe('https://lembretes-mayccoisa.web.app/oauth/token')
  })

  it('rotas de OAuth ainda respondem 501 e o resto 404', () => {
    expect(responder({ metodo: 'GET', caminho: '/oauth/authorize?x=1' }, config).status).toBe(501)
    expect(responder({ metodo: 'GET', caminho: '/qualquer' }, config).status).toBe(404)
  })
})
