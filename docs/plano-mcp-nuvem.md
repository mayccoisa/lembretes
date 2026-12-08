# Plano técnico · MCP na nuvem (Conectar IA pela conta)

Autor: eng-mcp · 08/12/2026 · base: master 554cb65 (v0.15.0)
Decisão de origem (dono, 08/12/2026): a pessoa cola um endereço no cliente de IA, entra com a conta do Lembretes e pronto. Nenhum token visível. A IA lê e escreve com as mesmas 14 ferramentas, sobre os dados da conta no Firestore. A tela de tokens sai da interface.

Este documento é só o plano. Nada foi implementado nem publicado.

## Decisões do dono (08/12/2026)

| Pergunta | Decisão |
| --- | --- |
| P1 · Servidor de autorização | Próprio, dentro da Cloud Function, com o login Google do app (Firebase Auth) dizendo quem é a pessoa. |
| P2 · Servidor local | Some da interface (a tela de tokens sai) e o código é removido depois. |
| P3 · Quais clientes | Qualquer cliente MCP com login, sempre com tela de consentimento mostrando o nome do cliente. |
| P4 · Fuso do "vence hoje" | `America/Sao_Paulo` fixo. |
| P5 · Exclusão | Pela conta a IA não apaga laço, só conclui (o laço fica desfeito, que tem volta no app). A ferramenta de excluir não existe no remoto, então o remoto expõe 13 ferramentas e não precisa de histórico de exclusão. |
| P6 · Partida a frio | `minInstances: 0`. |
| P7 · Escopo | Um escopo só, `lembretes`, leitura e escrita. |
| P8 · Endereço | `https://lembretes-mayccoisa.web.app/mcp` agora. |
| P9 · Lembrar o consentimento | Pular a tela quando o mesmo cliente já tem conexão ativa com o mesmo escopo. |

## Pré-voo (fatia 0, 08/12/2026)

| Item | Valor | Como foi lido |
| --- | --- | --- |
| Plano Blaze | Ativo (`billingEnabled: true`) | `gcloud billing projects describe lembretes-mayccoisa` |
| Firestore | `(default)`, `FIRESTORE_NATIVE`, `southamerica-east1` | `firebase firestore:databases:get` |
| Região da função | `southamerica-east1` (a mesma do banco) | decorre da linha acima |
| APIs de Functions | Ainda desligadas: `cloudfunctions`, `run`, `cloudbuild`, `artifactregistry`, `eventarc`. O primeiro `firebase deploy --only functions` liga sozinho. | `gcloud services list --enabled` |
| Node | 22 no `functions/package.json` (o Cloud Functions v2 aceita 20 e 22); a máquina roda 24 e o emulador aceita | `node --version` |
| Alerta de orçamento | Não verificado: a conta de faturamento não deixa a CLI ler orçamentos. **Pendente do dono antes da fatia 6**: criar no console de faturamento um alerta (sugestão: R$ 25 por mês, avisos em 50, 90 e 100%). | `gcloud billing budgets list` recusou |

## 0. Fontes consultadas (08/12/2026)

| Fonte | O que vale para nós |
| --- | --- |
| Spec MCP 2025-11-25, Authorization (modelcontextprotocol.io/specification/2025-11-25/basic/authorization) | Servidor MCP é resource server OAuth 2.1; DEVE publicar Protected Resource Metadata (RFC 9728) com `authorization_servers`; cliente descobre o AS por ela; AS publica RFC 8414; PKCE; `resource` (RFC 8707); 401 e 403 com `WWW-Authenticate` e `resource_metadata`; CIMD como forma de registro. |
| Spec MCP 2026-07-28 (blog.modelcontextprotocol.io/posts/2026-07-28) | Transporte sem handshake e sem sessão (cada POST carrega `MCP-Protocol-Version`, `Mcp-Method`); AS DEVERIA devolver `iss` (RFC 9207) e anunciar `authorization_response_iss_parameter_supported`; DCR formalmente obsoleto em favor de CIMD, ainda aceito por compatibilidade. |
| Claude, Authentication for connectors (claude.com/docs/connectors/building/authentication) e artigo de suporte 11175166 | Apps hospedados (web, Desktop, celular, Cowork) usam o redirect fixo `https://claude.ai/api/mcp/auth_callback`. Claude Code usa CIMD próprio (`https://claude.ai/oauth/claude-code-client-metadata`) e redirect loopback `http://localhost/callback` ou `http://127.0.0.1/callback` em porta variável. No conector personalizado a pessoa escolhe CIMD, DCR ou cliente próprio. Conector personalizado existe em Free, Pro, Max, Team e Enterprise. |
| ChatGPT, Authentication (developers.openai.com/plugins/build/auth) | Prefere CIMD; usa DCR se houver `registration_endpoint`. Com RFC 9207 (anunciar e devolver `iss`) usa o redirect estável `https://chatgpt.com/connector_platform_oauth_redirect`; sem isso, `https://chatgpt.com/connector/oauth/{callback_id}`. |
| Repositório local | `@modelcontextprotocol/server` 2.4.0 e `@modelcontextprotocol/client` 2.4.0 instalados; Rust aceita só 2025-06-18 e 2025-03-26 (`src-tauri/src/mcp/protocolo.rs:9-10`). |

Não verificado ainda: Codex (`codex mcp add --url` seguido de `codex mcp login`) e quais planos do ChatGPT liberam ferramenta de escrita em conector personalizado. Os dois entram como prova na fatia 7, e só declaramos compatibilidade do que for testado.

## 1. O que existe hoje

- **Firebase `lembretes-mayccoisa`**: Auth, Firestore, Hosting (`site/dist`, `/app/**` para o app web), Storage. `firebase.json` não tem bloco `functions`; não há Cloud Function no repositório. O transcritor roda fora do Firebase, em Node local com `firebase-admin` (`transcritor/src/firebase.mjs`).
- **Modelo no Firestore** (`firestore.rules`):
  - `usuarios/{uid}/lembretes/{id}`: o laço inteiro, no formato `remotoSchema` de `src/services/sincronizacaoService.ts` (`paraRemoto`/`deRemoto`). A Entrada vira `estado: 'ativo'` com `entrada: true`. Excluído vira tombstone com conteúdo zerado e `deletedAt`. Regra sem validação de campos.
  - `usuarios/{uid}/pastas/{pastaId}`: `{nome, ordem, createdAt, updatedAt, deletedAt}` com validação.
  - `usuarios/{uid}/lembretes_pasta/{lacoId}`: `{pastaId, updatedAt, deletedAt}`. A pasta mora fora do laço porque clientes v0.6.0 a v0.8.0 gravam o laço sem merge.
  - `usuarios/{uid}/tags/{chave}`: cadastro de tags.
  - Conflito resolvido por última escrita: `updatedAt`, desempate por `syncVersion` (`deveEnviar`, `gravarNaContaSeMaisNovo`).
- **MCP atual**: dois núcleos com o mesmo contrato. Rust no `lembretes.exe` (porta 49872, tokens na migração 009) e TS em `mcp/servidor.ts` + `mcp/banco.ts` (SQLite, reaproveita `src/contracts/*`). Contrato em `mcp/contrato/ferramentas.json`, casos em `mcp/contrato/casos/{leitura,escrita,pastas,entrada}.json`, guia em `mcp/contrato/guia-agente.md`.
- **Plano Blaze**: não há registro no repositório. Storage com bucket padrão exige Blaze em projetos criados depois de outubro de 2024, então é provável que já esteja; a fatia 0 confirma.

## 2. Arquitetura

```
Cliente de IA ──POST /mcp (Bearer)──> Hosting lembretes-mayccoisa.web.app
                                        └─ rewrite ─> Cloud Function v2 "mcp" (Node, mesma região do Firestore)
                                              ├─ /mcp                         servidor MCP Streamable HTTP, sem sessão
                                              ├─ /.well-known/oauth-protected-resource/mcp   RFC 9728
                                              ├─ /.well-known/oauth-authorization-server     RFC 8414
                                              ├─ /oauth/authorize  /oauth/token  /oauth/revoke  /oauth/register
                                              └─ /oauth/aprovar   (chamado pela página de consentimento)
Navegador da pessoa ──> /app/autorizar?pedido=...  (app web: login Firebase Auth + consentimento)
```

### 2.1 Onde roda o servidor MCP

- Uma Cloud Function de 2ª geração (`onRequest`), código em `functions/` no próprio repositório, servida pelo Hosting com rewrite. O endereço que a pessoa cola é **`https://lembretes-mayccoisa.web.app/mcp`**. Domínio estável, sem URL de função exposta.
- Rewrites novos em `firebase.json`, antes do `/app/**`: `/mcp`, `/oauth/**`, `/.well-known/oauth-protected-resource{,/**}` e `/.well-known/oauth-authorization-server{,/**}` para a função (o glob `oauth-**` não casou no emulador, 08/12/2026), com `region` explícita. Resposta sempre com `Cache-Control: no-store` para o CDN do Hosting não guardar nada.
- Região: a mesma do banco Firestore (fatia 0 lê `firebase firestore:databases:get`). Se o banco estiver em `southamerica-east1`, a função vai para lá.
- `maxInstances` baixo (5) como teto de custo; `minInstances` 0 (partida a frio de 1 a 3 s na primeira chamada; ver pergunta P6). Memória 256 MiB, timeout 30 s (o rewrite do Hosting corta em 60 s).
- Transporte **Streamable HTTP sem sessão e com resposta JSON** (sem SSE): só `POST /mcp`; `GET` e `DELETE` devolvem 405. Isso casa com a spec 2026-07-28 e com o modo stateless da 2025-06-18 e 2025-11-25, que os clientes atuais aceitam. Nada fica em memória entre chamadas, então qualquer instância atende qualquer chamada.
- SDK: `@modelcontextprotocol/server` 2.4.0, o mesmo do `mcp/servidor.ts`. A fatia 1 confere quais versões de protocolo a 2.4.0 negocia; o mínimo aceito é 2025-06-18, 2025-11-25 e, se o SDK suportar, 2026-07-28.

### 2.2 Onde roda o servidor de autorização

Firebase Auth não é um servidor OAuth para terceiros: não tem endpoint `authorize` para cliente arbitrário, não emite token com audiência do nosso recurso e não fala CIMD. Por isso o AS é **nosso, mínimo, dentro da mesma função**, com o Firebase Auth fazendo só a parte de saber quem é a pessoa.

Alternativa considerada: AS terceirizado (Stytch, WorkOS, Descope, Auth0). Resolve CIMD e DCR prontos, mas traz conta nova, custo por usuário ativo, um segundo login e dado de identidade fora do Firebase. Para 14 ferramentas e um único escopo, o AS próprio cabe em umas 400 linhas testáveis. Recomendo o próprio (pergunta P1).

Metadata publicada (RFC 8414), `issuer = https://lembretes-mayccoisa.web.app`:

- `authorization_endpoint`, `token_endpoint`, `revocation_endpoint`, `registration_endpoint`
- `response_types_supported: ["code"]`, `grant_types_supported: ["authorization_code","refresh_token"]`
- `code_challenge_methods_supported: ["S256"]` (o ChatGPT recusa AS sem esse campo)
- `token_endpoint_auth_methods_supported: ["none","client_secret_post","client_secret_basic"]`
- `client_id_metadata_document_supported: true`
- `authorization_response_iss_parameter_supported: true` (destrava o redirect estável do ChatGPT e cumpre a 2026-07-28)
- `scopes_supported: ["lembretes"]`

Protected Resource Metadata (RFC 9728) em `/.well-known/oauth-protected-resource/mcp`: `resource: https://lembretes-mayccoisa.web.app/mcp`, `authorization_servers: [issuer]`, `scopes_supported: ["lembretes"]`, `bearer_methods_supported: ["header"]`, `resource_name: "Lembretes"`.

### 2.3 Registro do cliente

Ordem de preferência, igual à da spec e dos clientes:

1. **CIMD**: `client_id` é uma URL https. O AS busca o documento (só https, sem IP privado ou loopback no destino, até 5 KB, timeout 3 s, cache pelo `Cache-Control` limitado a 24 h), confere que o `client_id` do documento é a própria URL e usa `client_name`, `logo_uri` e `redirect_uris` dele. Claude (hospedado e Claude Code) e ChatGPT usam esse caminho.
2. **DCR** (RFC 7591) em `/oauth/register`, por compatibilidade (Codex e clientes antigos). Cliente público, `token_endpoint_auth_method: none`, guardado em `mcp_clientes/{clientId}`; limite por IP; cliente sem uso há 30 dias é apagado por TTL.
3. **Cliente próprio**: não oferecemos. Ninguém precisa digitar client ID.

Política de `redirect_uri` (pergunta P3): a recomendação é aceitar só uma lista conhecida mais loopback.

- `https://claude.ai/api/mcp/auth_callback`
- `https://chatgpt.com/connector_platform_oauth_redirect` e `https://chatgpt.com/connector/oauth/{callback_id}`
- loopback `http://localhost/*` e `http://127.0.0.1/*` em qualquer porta (Claude Code, Codex, MCP Inspector), conforme RFC 8252
- Em todo caso o `redirect_uri` do pedido precisa bater exatamente com um dos `redirect_uris` do cliente (porta ignorada só no loopback).

### 2.4 Login e consentimento

1. O cliente chama `/oauth/authorize` com `client_id`, `redirect_uri`, `state`, `code_challenge` (S256), `resource` e `scope`. O AS valida tudo, grava `mcp_pedidos/{pedidoId}` (TTL 10 min) e redireciona para `/app/autorizar?pedido={pedidoId}`. Erro de cliente ou redirect inválido para na tela, nunca redireciona.
2. A página `/app/autorizar` é uma rota nova do app web, que já tem Firebase Auth. Sem sessão, mostra o login que o `/app` já usa (Google). Com sessão, mostra o consentimento: nome e ícone do cliente, o host para onde volta, a conta logada com troca de conta, e o que a IA poderá fazer ("ver, criar, editar, concluir e excluir seus lembretes, pastas e tags"). Botões Permitir e Cancelar.
3. Permitir faz `POST /oauth/aprovar` com o ID token do Firebase no header e o `pedidoId`. A função valida o ID token com `verifyIdToken(token, true)` (pega conta desativada ou sessão revogada), cria ou reaproveita a conexão em `usuarios/{uid}/conexoes_ia/{conexaoId}`, gera o código (uso único, 60 s, `mcp_codigos/{hash}`) e devolve a URL `redirect_uri?code=...&state=...&iss=...`. A página navega para ela.
4. Cancelar devolve `error=access_denied` com `state` e `iss`.
5. A página leva `frame-ancestors 'none'` (header no `firebase.json` para `/app/autorizar`) contra clickjacking.

### 2.5 Tokens de acesso e de renovação

- **Opacos**, 32 bytes aleatórios em base64url, prefixo `lma_` (acesso) e `lmr_` (renovação). Guardados só como HMAC-SHA256 com uma chave em Secret Manager, em `mcp_tokens/{hmac}`: `{uid, conexaoId, clientId, tipo, resource, escopo, expiraEm, criadoEm}`. Vazamento do banco não entrega token usável.
- Por que opaco e não JWT: revogação imediata sem lista negra e sem gerir chave de assinatura; custa uma leitura por chamada, que é centavo.
- Acesso vale **1 hora**. Renovação vale **60 dias deslizantes** e **gira a cada uso**: o token antigo vira marcado como usado; se um token usado voltar, a conexão inteira é revogada (detecção de reuso, OAuth 2.1).
- `/oauth/token` com `authorization_code` confere PKCE (`SHA256(verifier) == challenge`), `redirect_uri`, `client_id` e `resource` iguais aos do pedido. Código reutilizado revoga os tokens que ele gerou.
- O token sai com audiência fixa no recurso `https://lembretes-mayccoisa.web.app/mcp`; `/mcp` recusa token de outro `resource`. Nunca repassamos token a outro serviço e `/mcp` não aceita ID token do Firebase.
- `/oauth/revoke` (RFC 7009) apaga o token e, se for de renovação, a conexão.

### 2.6 Validação em cada chamada de `/mcp`

1. Sem `Authorization: Bearer` ou token inválido ou expirado: `401` com `WWW-Authenticate: Bearer resource_metadata="https://lembretes-mayccoisa.web.app/.well-known/oauth-protected-resource/mcp", scope="lembretes"`.
2. Lê `mcp_tokens/{hmac}` e `usuarios/{uid}/conexoes_ia/{conexaoId}` (2 leituras). Conexão ausente ou com `revogadaEm`: 401.
3. Atualiza `ultimoUsoEm` da conexão no máximo uma vez a cada 10 minutos (evita escrita por chamada).
4. Monta o repositório Firestore preso ao `uid` do token e entrega ao servidor MCP daquela requisição. O `uid` nunca vem de argumento de ferramenta.

### 2.7 Revogação pela tela Conectar IA

- `usuarios/{uid}/conexoes_ia/{conexaoId}`: `{clienteNome, clienteId, clienteIcone, criadaEm, ultimoUsoEm, revogadaEm}`. Regras: dono lê e apaga; ninguém escreve pelo cliente (só a função, pelo Admin SDK).
- A tela Conectar IA lista as conexões e tem Desconectar, que apaga o documento. A próxima chamada daquele cliente cai no passo 2 da validação e recebe 401; os tokens órfãos expiram por TTL.
- A mesma tela tem o endereço com botão Copiar e o passo a passo curto de cada cliente (Claude, ChatGPT, Claude Code, Codex). Não existe mais token na interface.

## 3. As 14 ferramentas sobre o Firestore

### 3.1 Reaproveitamento do contrato

- `mcp/contrato/ferramentas.json`, `guia-agente.md` e os casos ficam como fonte única. A nuvem roda os mesmos casos, como o Rust e o TS local já rodam.
- Refatoração em `mcp/` (fatia 2): extrair de `mcp/banco.ts` uma interface `RepositorioLembretes` com as operações que as ferramentas usam, e de `mcp/servidor.ts` uma função `registrarFerramentas(servidor, repositorio)`. O servidor local passa o repositório SQLite; a função passa o repositório Firestore preso ao `uid`.
- Mover `remotoSchema`, `paraRemoto`, `deRemoto`, `pastaParaRemoto` e o schema do vínculo de `src/services/sincronizacaoService.ts` para `src/contracts/remoto.ts`, sem dependência do SDK web. App web, app Tauri e função passam a gravar exatamente o mesmo formato.
- Regras de negócio continuam em `src/contracts/*` (`laco`, `pastas`, `tags`, `cadastroTags`, `ordem`): recorrência, oculto até o próximo ciclo, validação de nome de pasta, chave de tag, chave de ordem.
- `functions/` empacota com esbuild a partir de `mcp/` e `src/contracts/`, sem workspace npm novo.

### 3.2 Regras de gravação

- Toda escrita é transação: lê o documento, aplica a função de contrato, grava. Laço sempre com `set` inteiro no formato `paraRemoto` (os clientes antigos também gravam sem merge; preservar o campo `imagem` que já está lá).
- Toda escrita de laço define `updatedAt` agora, `syncVersion` + 1 e `revisao` nova. Assim o app Tauri e o web adotam a mudança pela regra de última escrita que já existe.
- Pasta do laço só em `lembretes_pasta/{lacoId}`; nunca um campo `pastaId` dentro do laço.
- Leitura de laços com `where('deletedAt', '==', null)` para não pagar tombstone.

### 3.3 Matriz ferramenta × operação no Firestore

| Ferramenta | Efeito | Firestore |
| --- | --- | --- |
| `entender_lembretes` | leitura | nenhuma; texto do guia |
| `resumo_vencimentos_hoje` | leitura | `lembretes` ativos + `lacoVenceHoje` no fuso da pessoa (P4) |
| `listar_lacos` | leitura | `lembretes` não excluídos + `lembretes_pasta` + `pastas` para o nome da pasta; filtros de visão em memória |
| `listar_tags` | leitura | tags dos laços ativos unidas a `tags` sem `deletedAt` |
| `listar_pastas` | leitura | `pastas` sem `deletedAt` em `ordenarPastas` + contagem por `lembretes_pasta` |
| `criar_ou_atualizar_laco` | escrita idempotente | busca por `chaveExterna` (`where('chaveExterna','==',x)`); cria ou atualiza o laço; pasta opcional grava o vínculo no mesmo lote |
| `atualizar_laco` | escrita | transação no laço |
| `desfazer_laco` | escrita | transação; recorrente usa `calcularProximoCicloRecorrente` |
| `reamarrar_laco` | escrita | transação no laço |
| `excluir_laco` | destrutiva | tombstone `paraRemoto` com `deletedAt` + vínculo com `deletedAt` (P5 sobre histórico) |
| `criar_pasta` | escrita | confere nome único por `chaveNomePasta`, `ordem` por `gerarChaveEntre`, grava `pastas/{id}` |
| `renomear_pasta` | escrita idempotente | transação na pasta, mesma validação |
| `apagar_pasta` | destrutiva | lote: pasta com `deletedAt` e cada vínculo dela com `pastaId: null` (o mesmo que `pastasContaService.ts:101-104` faz) |
| `mover_laco_para_pasta` | escrita idempotente | `lembretes_pasta/{lacoId}` com `pastaId` ou `null`; confere que laço e pasta existem |

Erros seguem o contrato atual (mensagem que instrui o agente, `isError: true`). Laço ou pasta de outro `uid` é inalcançável por construção, porque todo caminho começa em `usuarios/{uid}`.

### 3.4 Convivência com os apps

- App web logado: vê a mudança em segundos pelo `onSnapshot` que já existe.
- App Tauri logado: adota na próxima sincronização pela regra de última escrita. Edição offline no PC ao mesmo tempo que a IA edita na nuvem: vence a mais nova, como já acontece entre PC e web.
- Quem não entrou na conta: a nuvem não enxerga os laços que só existem no PC. A tela Conectar IA passa a pedir login antes de mostrar o endereço.

### 3.5 Limitações e dívidas das fatias 3 e 4 (08/12/2026)

- **`notificadoEm` não existe na conta.** O campo é do PC, que notifica, e o app zera ao aplicar um laço vindo da conta. Pela nuvem a IA sempre vê `notificadoEm: null`, sem saber o que o PC já notificou; e uma edição feita pela IA regrava o laço e, quando o PC adota a versão nova, o lembrete pode notificar de novo. Os casos de contrato comparam com esse campo cortado.
- **`imagemUrl` sai sempre nula.** A escrita preserva o campo `imagem` do documento, mas o MCP não monta a URL do Storage.
- **`syncVersion` sobe 2 numa chamada só** quando `criar_ou_atualizar_laco` acha o laço pela `chaveExterna` e troca a pasta: um passo pela troca de pasta e outro pela edição. É o que o SQLite faz e o caso de contrato `chaveExterna da semente atualiza o laco existente e pasta null tira da pasta` fixa esse número; mudar exige mudar os três servidores juntos.
- **Índice composto sem deploy configurado.** O topo do grupo usa `deletedAt`, `estado` e `fixado` por igualdade mais `orderBy('ordem')`, com o índice em `firestore.indexes.json`. O `firebase.json` ainda não tem `"indexes": "firestore.indexes.json"` na chave `firestore`; sem isso, `firebase deploy --only firestore` não publica o índice e a consulta falha em produção. Entra na fatia 6, antes do primeiro deploy da função.
- **Dia do limite em UTC.** O contador diário vira às 00:00 UTC (21:00 em Brasília); o do minuto não tem fuso.
- **Leituras que ainda percorrem a conta:** `listar_lacos`, `listar_tags`, `listar_pastas` e o resumo de hoje leem os laços vivos inteiros, como a seção 5 já estima. As escritas não: buscam por `chaveExterna`, pelo topo do grupo e pelos vínculos vivos da pasta.

## 4. Segurança

- **Escopo por uid**: o `uid` sai só do token; o repositório recebe o `uid` no construtor e monta todo caminho a partir dele. Teste de isolamento na fatia 4: duas contas no emulador, ferramenta da conta A com id de laço da conta B devolve "não encontrado".
- **Coleções internas** (`mcp_clientes`, `mcp_pedidos`, `mcp_codigos`, `mcp_tokens`, `mcp_limites`): regra `allow read, write: if false`; só o Admin SDK da função toca. TTL do Firestore no campo `expiraEm`.
- **Limite de uso**: escrita até 60 por minuto e 1.000 por dia por `uid`, contador em `mcp_limites/{uid}` dentro da mesma transação da escrita; leitura com limite em memória por instância (120 por minuto) mais o teto de `maxInstances`. Estouro devolve erro de ferramenta com a hora de liberar. `/oauth/register`, `/oauth/authorize` e `/oauth/token` com limite por IP.
- **CORS e Origin**: `/mcp`, metadata e `/oauth/token` respondem preflight com `Access-Control-Allow-Origin: *` e expõem `WWW-Authenticate` (não há cookie, a credencial é só o Bearer). Se vier header `Origin` em `/mcp` fora da lista (`https://claude.ai`, `https://chatgpt.com`, loopback), 403, conforme a recomendação da spec contra DNS rebinding. Cliente nativo não manda `Origin` e passa.
- **Consentimento sempre visível** na primeira conexão de cada cliente; o host de retorno aparece por extenso. Cliente vindo de DCR leva o selo "não verificado".
- **Logs** sem token e sem conteúdo de laço: só `uid` com hash, ferramenta, duração e resultado.
- **Anotações** (`readOnlyHint`, `destructiveHint`) continuam as do contrato; elas descrevem o risco, quem bloqueia é o servidor.

## 5. Custo

Pressupõe Blaze (Cloud Functions exige). Uso típico de uma pessoa, 200 chamadas por dia e 300 laços:

| Item | Uso estimado | Faixa gratuita | Custo |
| --- | --- | --- | --- |
| Invocações da função | 6 mil por mês | 2 milhões por mês | zero |
| CPU e memória (256 MiB, ~300 ms) | ~500 GB-s por mês | 400 mil GB-s | zero |
| Leituras Firestore | 2 por chamada de autenticação + até 300 por `listar_lacos` | 50 mil por dia | zero até ~150 listagens por dia; acima, centavos |
| Escritas Firestore | poucas dezenas por dia | 20 mil por dia | zero |
| Secret Manager (chave do HMAC) | 1 segredo | 6 versões ativas grátis | zero |
| `minInstances: 1` (opcional) | instância sempre de pé | não coberto | alguns dólares por mês (P6) |

Fatia 0 cria alerta de orçamento de US$ 5 no projeto. O teto de `maxInstances` e o limite por `uid` seguram abuso.

## 6. O servidor local

Recomendação (P2): a nuvem vira o caminho único na interface. Na versão que publica a fatia 8, a tela de tokens sai e o servidor local deixa de subir por padrão, mas o código Rust fica por uma versão atrás de uma opção escondida, para quem precisa usar sem conta ou offline. Na versão seguinte, se ninguém reclamou, sai `src-tauri/src/mcp/*`, a ponte `--mcp-ponte` e a tabela de tokens (migração nova que a remove). `mcp/servidor.ts` (TS local) continua como banco de testes do contrato e ferramenta de desenvolvimento.

## 7. Fatias

Cada fatia fecha sozinha, com teste e sem depender da seguinte. Teste e revisão andam por par de fatias (1+2, 3+4, 5+6, 7+8).

**Fatia 0 · Pré-voo, sem código (30 min)**
Confirmar plano Blaze, região do Firestore, provedores do Firebase Auth em uso, versão de Node aceita pelo Cloud Functions; criar alerta de orçamento; respostas do dono às perguntas da seção 8.
Pronto: valores anotados no topo deste documento.

**Fatia 1 · Esqueleto da função e descoberta**
`functions/` com a função `mcp`, rewrites no `firebase.json`, PRM e metadata do AS publicadas, `/mcp` respondendo 401 com `WWW-Authenticate` correto.
Pronto: no emulador e num canal de preview do Hosting, `curl -i -X POST .../mcp` devolve 401 com `resource_metadata`; os dois `.well-known` devolvem JSON válido; MCP Inspector chega até a tela de autorização (que ainda dá 501).

**Fatia 2 · Repositório como interface, sem mudança de comportamento**
`RepositorioLembretes`, `registrarFerramentas`, `src/contracts/remoto.ts`; servidor local TS e app web usam os módulos novos.
Pronto: `npm test` e testes do contrato verdes; diff do app web só de import.

**Fatia 3 · Repositório Firestore, leitura**
As 5 ferramentas de leitura sobre o emulador.
Pronto: casos de `leitura.json` (e a parte de leitura de `pastas.json`) verdes contra o emulador com sementes equivalentes a `semente.sql`.

**Fatia 4 · Repositório Firestore, escrita**
As 9 de escrita, transações, contador de limite, teste de isolamento entre contas.
Pronto: casos de `escrita.json`, `pastas.json` e `entrada.json` verdes no emulador; todo documento gravado passa em `remotoSchema`; `deRemoto` devolve o laço esperado; conta A não alcança conta B.

**Fatia 5 · Servidor de autorização**
`authorize`, `aprovar`, `token`, `revoke`, `register`, CIMD com proteção de SSRF, página `/app/autorizar` com login e consentimento.
Pronto: fluxo completo no emulador com `@modelcontextprotocol/client` 2.4.0 fazendo o papel de cliente; testes que recusam PKCE errado, `redirect_uri` divergente, código reutilizado, renovação reutilizada (revoga a conexão), `resource` diferente, CIMD com `client_id` divergente e CIMD apontando para IP privado.

**Fatia 6 · `/mcp` autenticado em preview**
Liga token, repositório e ferramentas; CORS, Origin, limite de leitura; publica num canal de preview com conta de teste isolada.
Pronto: cliente de teste conecta, `listar_lacos` devolve os laços da conta de teste, `criar_ou_atualizar_laco` aparece no `/app` do preview; Desconectar via apagar o documento da conexão faz a próxima chamada dar 401.

**Fatia 7 · Prova nos clientes reais (precisa do aval do dono para publicar em produção)**
Publicação em produção da função e dos rewrites; conta de teste; em cada cliente: adicionar o endereço, entrar, consentir, listar, criar um laço, conferir no `/app`, desconectar.
Pronto: tabela de compatibilidade no `docs/MCP.md` com cliente, versão e data, só com o que passou: Claude web, Claude Desktop, Claude celular, Claude Code, ChatGPT, Codex.

**Fatia 8 · Tela Conectar IA nova**
Lista de conexões, Desconectar, endereço com Copiar, passos por cliente, pedido de login para quem não tem conta; sai a tela de tokens.
Pronto: teste de interface da lista e do Desconectar; no app real, desconectar o Claude e ver a chamada seguinte pedir login de novo; nenhuma rota leva à tela de tokens.

**Fatia 9 · Servidor local conforme P2**
Desligado por padrão, opção escondida, notas da versão.
Pronto: app sobe sem abrir a porta 49872; com a opção ligada, os testes de contrato do Rust continuam verdes.

## 8. Perguntas que só o dono decide

- **P1 · AS próprio ou terceirizado.** Recomendo o próprio dentro da função (sem conta nova, sem custo por usuário, login único com o Firebase). Terceirizado entrega mais rápido o CIMD e o DCR, mas traz segundo login e custo.
- **P2 · Destino do servidor local.** Recomendo esconder por uma versão e remover na seguinte. Alternativas: remover já, ou manter visível como "modo sem conta".
- **P3 · Quais clientes podem conectar.** Recomendo lista conhecida (Claude, ChatGPT) mais loopback (Claude Code, Codex, Cursor e afins). Aberto a qualquer cliente MCP via DCR é mais flexível e mais exposto a phishing de consentimento.
- **P4 · Fuso do "vence hoje".** O servidor local usava o relógio do PC. Na nuvem: fixo em America/Sao_Paulo (recomendado, simples), ou guardar o fuso da pessoa no perfil quando o app sincroniza.
- **P5 · Histórico de exclusão.** O local grava em `lacos_historico` (imutável); a conta só tem o tombstone, que zera o conteúdo. Opções: aceitar (o PC guarda o histórico quando sincroniza), ou criar `usuarios/{uid}/historico` gravado pela função antes de zerar.
- **P6 · Partida a frio.** `minInstances: 0` (custo zero, 1 a 3 s na primeira chamada depois de ociosidade) ou `1` (resposta sempre rápida, alguns dólares por mês). Recomendo 0.
- **P7 · Escopo único ou leitura separada de escrita.** Recomendo um escopo `lembretes` com consentimento claro. Separar permite conectar "só leitura", ao custo de mais uma escolha na tela.
- **P8 · Endereço.** `https://lembretes-mayccoisa.web.app/mcp` agora, ou esperar um domínio próprio. Trocar depois obriga cada pessoa a reconectar.
- **P9 · Lembrar o consentimento.** Mostrar sempre que o cliente pedir nova autorização, ou pular quando a conexão daquele cliente já existe. Recomendo pular só se a conexão estiver ativa e o escopo for o mesmo.
