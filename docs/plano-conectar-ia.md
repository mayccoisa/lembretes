# Plano técnico · Conectar IA

PRD: [PRD-conectar-ia.md](PRD-conectar-ia.md). Autor: eng-arquiteto. Data: 07/12/2026. Base medida: app 0.11.1, `lembretes.exe` de release com **13,3 MB** (teto 15 MB do `CLAUDE.md`), boot do mural **118,8 KB gzip** (teto 120 KB), MCP Node com **13 ferramentas** em `mcp/servidor.ts`, migrações até a **007** em `src-tauri/src/db.rs`, porta `127.0.0.1:49871` já usada pela instância única e pelo sinal `RECARREGAR`.

## 1. Decisões técnicas

### a) Como atender MCP sem Node: núcleo MCP em Rust dentro do `lembretes.exe`, implementação mínima, sem `rmcp`

**Recomendação:** reimplementar o MCP em Rust no próprio Tauri, com um despachante JSON-RPC mínimo escrito por nós (protocolo Streamable HTTP no modo sem sessão e só com resposta `application/json`) e o servidor HTTP sobre `tiny_http` numa thread própria. As 13 ferramentas são portadas para um módulo Rust que usa a mesma conexão SQLite do app.

Motivo, pesando os três critérios do pedido:

| Critério | Sidecar Node (SEA, pkg, bun) | `rmcp` + `axum` | Mínimo próprio + `tiny_http` |
|---|---|---|---|
| Tamanho | runtime Node ou Bun soma de 50 a 90 MB: estoura o teto de 15 MB sozinho | `axum`, `hyper`, SSE e `schemars` somam por estimativa 1 a 2 MB; sobra só 1,7 MB de folga | estimativa de 0,2 a 0,4 MB (a medir na fatia 2) |
| Paridade com `mcp/servidor.ts` | total (é o mesmo código) | precisa portar as ferramentas | precisa portar as ferramentas |
| Manutenção | uma implementação, mas build com dois toolchains e antivírus implicando com executável empacotado | duas implementações | duas implementações |

O sidecar sai pelo tamanho, que é regra declarada do produto (T-04 no `CLAUDE.md`). Entre `rmcp` e o mínimo próprio, o protocolo que precisamos é pequeno: `initialize`, `notifications/initialized`, `ping`, `tools/list` e `tools/call`, sem servidor iniciando conversa com o cliente, sem recurso, sem prompt e sem streaming. A especificação permite servidor que responde `POST` só com `application/json` e devolve 405 no `GET` (sem fluxo SSE). Isso cabe em um módulo de algumas centenas de linhas, testável sem rede, e não come a folga do executável. O `tokio` do Tauri não é necessário para isso: `tiny_http` é síncrono e roda numa thread dedicada, longe do laço da interface.

**Dependência nova (T-04, justificativa escrita):** `tiny_http`. Resolve: aceitar HTTP/1.1 em `127.0.0.1` sem escrever parser de HTTP à mão. Pesa: estimativa abaixo de 0,3 MB no executável, sem `tokio` próprio; a fatia 2 mede o antes e o depois. Substitui: nada, é capacidade nova. Se a medida passar de 0,5 MB, a alternativa é `std::net::TcpListener` com leitura de requisição restrita (só `POST /mcp`, `Content-Length` obrigatório, corpo até 1 MB).

**Duas implementações, como não divergirem:** o Node `stdio` continua (decisão 2 do dono), então a paridade vira teste, não promessa:

1. O guia do agente (`GUIA_AGENTE`) e as descrições das ferramentas saem do TypeScript para `mcp/contrato/guia-agente.md` e `mcp/contrato/ferramentas.json` (nome, descrição, anotações). O Node lê esses arquivos; o Rust os embute com `include_str!`.
2. `mcp/contrato/casos/*.json` guarda casos de chamada e resultado esperado (entrada, banco semeado, saída `dados`). O `vitest` roda os casos contra o servidor Node e o `cargo test` contra o núcleo Rust. Caso que passa num lado e falha no outro reprova a fatia.
3. O `tools/list` dos dois lados é comparado por teste (nomes, `inputSchema` normalizado, anotações).

Decisão contrariada registrada: o `CLAUDE.md` chama o `mcp/` de "Servidor MCP oficial". Com este plano, o servidor oficial para quem instala o app passa a ser o núcleo Rust; o `mcp/` vira implementação de referência congelada para quem já usa (pendência P-04 do PRD). O mapa do `CLAUDE.md` deve ser atualizado na fatia 7.

### b) Porta: fixa em 49872, com troca manual se ocupada

**Recomendação:** porta preferida **49872** (vizinha da 49871 que o app já usa, na faixa dinâmica 49152 a 65535, sem serviço conhecido). Endereço: `http://127.0.0.1:49872/mcp`.

Se a porta estiver ocupada ao ligar:

* o servidor não liga e o estado fica `PortaOcupada { porta }`;
* o app tenta um `GET /saude` na porta: se responder `{"app":"lembretes"}` é outra instância do próprio Lembretes (não deveria acontecer por causa da instância única, mas o estado diz isso);
* a tela oferece trocar a porta; a porta escolhida fica gravada em `mcp_config` (migração 009) e vale a partir dali.

Por que não pular sozinho para a próxima porta livre: o Codex e o Claude Code guardam a URL com a porta. Uma porta que muda sem a pessoa saber quebra essas conexões em silêncio. Melhor falhar visível e pedir a troca, avisando que as conexões HTTP precisam ser refeitas (RN-17). O Claude Desktop não depende da porta (ver item c).

### c) Ponte para o Claude Desktop e configuração de cada cliente

**Claude Desktop: `lembretes.exe --mcp-ponte` falando `stdio` com o núcleo Rust no próprio processo, validando o token no banco a cada chamada.**

Decisão contrariada registrada: o exemplo do pedido era a ponte repassar ao servidor HTTP local. Recomendo a ponte rodar o mesmo núcleo dentro do próprio processo, porque:

* funciona com o app fechado, como o MCP `stdio` de hoje funciona (o Claude Desktop costuma abrir antes do Lembretes no login do Windows);
* não depende da porta, então porta ocupada ou trocada não quebra o Claude Desktop;
* a paridade é a mesma, porque é o mesmo módulo Rust;
* a revogação continua imediata: a ponte lê o token de `LEMBRETES_TOKEN` e confere em `mcp_tokens` a cada `tools/call`; revogado devolve erro JSON-RPC "Token revogado. Gere outro em Conectar IA" e encerra.

Custo aceito: dois processos podem escrever no SQLite ao mesmo tempo (app e ponte). Já é o caso hoje com o Node, e o banco opera em `WAL` com `busy_timeout`. Depois de escrever, a ponte manda o `RECARREGAR` para `127.0.0.1:49871` como o `mcp/banco.ts` já faz, e o mural atualiza (RN-10).

A decisão 5 do dono (servidor liga com o app) continua valendo para o HTTP; a ponte não abre porta nenhuma.

Detalhes da ponte em `src-tauri/src/main.rs`: o argumento é lido **antes** do `tauri::Builder` e antes da checagem de instância única, para a ponte não abrir janela, não registrar atalho global e não disputar a 49871. O caminho do banco é resolvido igual ao `resolverCaminhoBanco` do Node (`%APPDATA%\com.mayconrocha.lembretes\lembretes.db`), sem `AppHandle`.

Trecho gravado em `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "lembretes": {
      "command": "C:\\Users\\<usuario>\\AppData\\Local\\Lembretes\\lembretes.exe",
      "args": ["--mcp-ponte"],
      "env": { "LEMBRETES_TOKEN": "lmb_..." }
    }
  }
}
```

O `command` é o `std::env::current_exe()` no momento do clique.

Caminho do arquivo:

* instalação comum do Claude Desktop: `%APPDATA%\Claude\claude_desktop_config.json`;
* instalação pela Microsoft Store (MSIX): o arquivo fica virtualizado em `%LOCALAPPDATA%\Packages\Claude_<id>\LocalCache\Roaming\Claude\claude_desktop_config.json` (**a confirmar**: o sufixo do pacote e se a virtualização vale para a versão atual). A gravação procura primeiro o caminho comum; se não existir e existir a pasta do pacote, usa a do pacote; se não achar nenhum, a tela mostra o trecho para copiar.

**Codex: HTTP direto, com o token no cabeçalho.**

Arquivo: `%USERPROFILE%\.codex\config.toml` (o Codex usa `~/.codex` também no Windows; respeitar `CODEX_HOME` se a variável existir). Trecho gravado:

```toml
[mcp_servers.lembretes]
url = "http://127.0.0.1:49872/mcp"
http_headers = { Authorization = "Bearer lmb_..." }
```

Alternativa suportada pelo Codex: `bearer_token_env_var = "LEMBRETES_TOKEN"`, que exige a pessoa criar variável de ambiente. Recomendo `http_headers` porque fecha em um clique e o token já está em claro no PC de qualquer forma (item d). **A confirmar** na versão do Codex instalada: o nome exato das chaves `url`, `http_headers` e `bearer_token_env_var`, e se ainda é preciso `experimental_use_rmcp_client = true` para servidor HTTP. A fatia 6 começa por essa verificação no CLI real (`codex mcp list`) antes de escrever código.

Edição do TOML sem dependência nova: o app troca só o bloco que começa em `[mcp_servers.lembretes]` e vai até o próximo cabeçalho `[`, ou acrescenta o bloco no fim. Antes de gravar, valida que o arquivo é TOML legível com um analisador mínimo de cabeçalhos; arquivo com sintaxe que o analisador não entende cai na RN-14 (não grava, mostra o trecho). Se a fatia 6 mostrar que isso é frágil demais, `toml_edit` entra com justificativa medida.

**Claude Code: comando pronto, nada gravado pelo app.**

```
claude mcp add --transport http --scope user lembretes http://127.0.0.1:49872/mcp --header "Authorization: Bearer lmb_..."
```

O Claude Code grava em `%USERPROFILE%\.claude.json` com `--scope user`. O comando é montado por função pura no contrato (testada), não no Rust.

### d) Onde guardar os tokens e o que fica aberto

**Recomendação:** tabela nova `mcp_tokens` na migração 009, **token em claro**, sem DPAPI.

Motivo: o token é sempre copiável (decisão 3), então precisa ser recuperável. DPAPI (cifra atrelada ao usuário do Windows) só protege contra quem copia o arquivo do banco para outra máquina ou outro usuário. Só que o mesmo token já fica em claro no `claude_desktop_config.json`, no `config.toml` e no `.claude.json`, na mesma pasta de usuário. DPAPI aqui daria trabalho e sensação de segurança sem fechar ataque real.

O que o token protege de fato:

* outro usuário do mesmo Windows (a porta em `127.0.0.1` é visível a todos os usuários da máquina; sem token, leria e escreveria laços);
* página web aberta no navegador (CSRF e DNS rebinding), junto com a checagem de `Origin` e `Host` abaixo.

**Ataque que fica aberto, declarado:** qualquer programa rodando como o mesmo usuário do Windows lê o token (no banco ou nos arquivos de config) e usa o MCP com leitura e escrita. Esse mesmo programa já poderia abrir o `lembretes.db` direto, então o token não piora nada; mas também não protege contra malware do próprio usuário. Isso vale igual para o MCP `stdio` de hoje.

Cuidados obrigatórios:

* `mcp_tokens` e `mcp_config` ficam fora de `sincronizacaoService` e de `listar_para_sincronizar` (RN-19); teste prova que a sincronização não lê essas tabelas.
* **Backup não leva token (revisão das fatias 3a e 3b, 07/12/2026).** Das duas saídas (não copiar `mcp_tokens` para o backup, ou apagar a tabela na cópia), ficou a segunda, por ser a mais simples: os dois backups copiam o arquivo inteiro (`fs::copy` de `backups/lembretes-ultimo.db` na abertura e `VACUUM INTO` antes de vincular a conta), e copiar tabela por tabela obrigaria a manter uma lista que envelhece a cada migração. Depois de cada cópia, `tokens::apagar_tokens_da_copia` apaga as linhas de `mcp_tokens` com `secure_delete` ligado, para o valor não sobrar nas páginas livres. `mcp_config` (só a porta) fica. Restaurar um backup devolve o mural sem tokens: o usuário gera um token novo em Conectar IA. Cópia de banco anterior à migração 009 não tem a tabela e fica como está. Teste: `backup_nao_leva_os_tokens`.
* Token nunca vai para log, `eprintln!` nem mensagem de erro; erro de autenticação não ecoa o token recebido.
* Formato: `lmb_` seguido de 43 caracteres base64url de 32 bytes aleatórios do sistema (`getrandom`, que já vem por `uuid` v4; sem dependência nova). Prefixo `lmb_` facilita achar o token vazado em varredura de segredo.
* Comparação: busca pelo valor exato no SQLite com índice único; a latência de rede local torna ataque de tempo irrelevante, e o espaço de 256 bits impede adivinhação. **Decisão confirmada na fatia 2 (revisão de 07/12/2026):** fica a busca por índice, sem comparação em tempo constante. Comparar em tempo constante depois de buscar não esconderia o tempo da própria busca no índice; o servidor só escuta em loopback, onde quem mede tempo já roda como um usuário da máquina; e o token tem 256 bits aleatórios. Risco aceito como baixo.

**CORS, `Origin` e `Host` (contra DNS rebinding):**

* escuta só em `127.0.0.1:<porta>` (RN-01);
* `Host` precisa ser exatamente `127.0.0.1:<porta>` ou `localhost:<porta>`; qualquer outro, 403 (é isso que derruba DNS rebinding, em que o navegador manda `Host: site-do-atacante`);
* qualquer requisição com cabeçalho `Origin` recebe 403 (clientes MCP de desktop não mandam `Origin`; navegador sempre manda em `POST` entre origens);
* o servidor não envia nenhum cabeçalho `Access-Control-Allow-*` e responde 403 a `OPTIONS`, então nenhuma página consegue ler resposta;
* `Authorization: Bearer` obrigatório em toda rota menos `GET /saude`, que só devolve `{"app":"lembretes"}` (sem dado);
* corpo limitado a 1 MB; `Content-Type` diferente de `application/json` recebe 415;
* ordem das checagens: `Host`, `Origin`, token, depois o corpo. Nada do banco é lido antes do token valer.

## 2. Fronteiras e onde cada código mora

| Regra | Fronteira | Onde mora |
|---|---|---|
| T-01 (`CLAUDE.md`, fronteira 1) | Componente da tela nunca chama `invoke` nem `@tauri-apps/*` | `src/components/conectar-ia/` só consome `src/hooks/useConectarIa.ts` |
| T-01 | Toda chamada nativa passa por serviço | `src/services/conectarIaService.ts`, sobre `tauriBridge.ts` |
| T-01, web | No `/app` web o serviço não chama nativo | `conectarIaService` consulta `plataforma.ts`; na web devolve `{ disponivel: false }` |
| Contratos puros (`CLAUDE.md`, mapa) | Tipos, validação de nome e montagem do comando do Claude Code | `src/contracts/conectarIa.ts` |
| T-21 (fronteira 2) | Nenhum valor visual na tela nova | só variáveis semânticas de `src/theme/tokens.css` |
| T-05 / T-19 (fronteira 3) | Botões, campos, seletor e lista vêm de `src/components/ui/` | variante que faltar entra no primitivo |
| T-03 (fronteira 4) | Consultas de `mcp_tokens`, `mcp_config` e das 14 ferramentas com colunas explícitas | `src-tauri/src/mcp/` |
| T-09 (orçamento) | A tela não entra no boot (118,8 de 120 KB) | `React.lazy` no ponto de entrada, igual aos outros modais |
| T-08 (fronteira 5) | Sem traço como conectivo em código, texto e testes | `npm run check:traco` |
| Fronteira nativa | Núcleo MCP, HTTP, ponte, tokens e escrita de config de terceiros são Rust | `src-tauri/src/mcp/` (abaixo) |

Módulos Rust novos:

| Arquivo | Responsabilidade |
|---|---|
| `src-tauri/src/mcp/mod.rs` | Exporta o núcleo e o ciclo de vida do servidor |
| `src-tauri/src/mcp/tokens.rs` | CRUD de `mcp_tokens` e leitura de `mcp_config`; validação de nome |
| `src-tauri/src/mcp/protocolo.rs` | Despachante JSON-RPC (`initialize`, `ping`, `tools/list`, `tools/call`), sem rede e sem banco próprio |
| `src-tauri/src/mcp/ferramentas.rs` | As 14 ferramentas (13 de origem mais `listar_tags`, que veio com a v0.14.0) sobre `rusqlite`, reaproveitando o que `db.rs` e `db/pastas.rs` já fazem para o app |
| `src-tauri/src/mcp/http.rs` | `tiny_http`, checagens de `Host`, `Origin`, token e corpo; liga e desliga |
| `src-tauri/src/mcp/ponte.rs` | Laço `stdio` linha a linha para `--mcp-ponte` |
| `src-tauri/src/mcp/clientes.rs` | Prévia e gravação da config do Claude Desktop e do Codex, com backup |

O que fica de fora de propósito: nada em `src/services/lacosService.ts`, `useLacos.ts` ou no mural muda. A escrita via HTTP dentro do processo do app avisa as janelas pelo mesmo evento que os comandos do app já emitem; a ponte avisa por `RECARREGAR`.

## 3. Contratos

### Comandos Tauri (registrados em `generate_handler!` de `lib.rs`)

```rust
// Tipos serializados em camelCase para o front
struct TokenMcp { id: String, nome: String, token: String, criadoEm: String, ultimoUsoEm: Option<String> }
enum EstadoServidorMcp { Desligado, Ligado { porta: u16, endereco: String }, PortaOcupada { porta: u16, outroLembretes: bool }, Erro { mensagem: String } }
enum ClienteIa { ClaudeDesktop, Codex }
struct PreviaConexao { cliente: ClienteIa, caminho: Option<String>, existe: bool, substituiEntrada: bool, trecho: String, erroLeitura: Option<String> }
struct ResultadoConexao { caminho: String, backup: Option<String>, criado: bool }

listar_tokens_mcp() -> Result<Vec<TokenMcp>, String>              // só ativos, mais novo primeiro
criar_token_mcp(nome: String) -> Result<TokenMcp, String>         // liga o servidor se estava desligado
revogar_token_mcp(id: String) -> Result<(), String>               // desliga o servidor se era o último
estado_servidor_mcp() -> Result<EstadoServidorMcp, String>
definir_porta_mcp(porta: u16) -> Result<EstadoServidorMcp, String> // 1024 a 65535, religa
previa_conexao_cliente_ia(cliente: ClienteIa, token_id: String) -> Result<PreviaConexao, String>
conectar_cliente_ia(cliente: ClienteIa, token_id: String) -> Result<ResultadoConexao, String>
```

Erros voltam como texto pronto para a tela, em português, sem o valor do token.

### Serviço e hook do front

```ts
// src/contracts/conectarIa.ts
export interface TokenMcp { id: string; nome: string; token: string; criadoEm: string; ultimoUsoEm: string | null }
export type EstadoServidorMcp = { tipo: 'desligado' } | { tipo: 'ligado'; porta: number; endereco: string } | { tipo: 'portaOcupada'; porta: number; outroLembretes: boolean } | { tipo: 'erro'; mensagem: string };
export function validarNomeToken(nome: string, ativos: readonly TokenMcp[]): string | null; // mensagem ou null
export function montarComandoClaudeCode(endereco: string, token: string): string;

// src/services/conectarIaService.ts
disponivel(): boolean                       // false no /app web
listarTokens(): Promise<TokenMcp[]>
criarToken(nome: string): Promise<TokenMcp>
revogarToken(id: string): Promise<void>
estadoServidor(): Promise<EstadoServidorMcp>
definirPorta(porta: number): Promise<EstadoServidorMcp>
previaConexao(cliente: 'claude-desktop' | 'codex', tokenId: string): Promise<PreviaConexao>
conectar(cliente: 'claude-desktop' | 'codex', tokenId: string): Promise<ResultadoConexao>
copiarToken(token: string): Promise<void>   // área de transferência, pelo mesmo caminho que o app já usa

// src/hooks/useConectarIa.ts: loja com useSyncExternalStore, como useLacos; recarrega tokens e estado depois de cada escrita e ao focar a janela (último uso muda por fora).
```

### Endpoint HTTP

* `POST /mcp`: corpo JSON-RPC 2.0 (objeto único; lote não é aceito, a versão 2025-06-18 do protocolo removeu lote). Resposta `200 application/json` para requisição; `202` sem corpo para notificação.
* `GET /mcp`: 405 (sem fluxo SSE).
* `DELETE /mcp`: 405 (sem sessão; não emitimos `Mcp-Session-Id`).
* `GET /saude`: `200 {"app":"lembretes"}`, sem token.
* Versão de protocolo: responde com a versão pedida pelo cliente se for `2025-06-18` ou `2025-03-26`; senão, `2025-06-18`. **A confirmar** na fatia 2 se algum dos três clientes exige versão mais nova na data da implementação.

## 4. Migração 009

Renumerada de 008 para 009 em 07/12/2026: a v0.14.0 publicou a 008 com o cadastro de tags (`tags_cadastro`). A dos tokens vem depois dela, dentro de transação, no mesmo padrão da 006 e da 007, e termina em `PRAGMA user_version = 9` (`VERSAO_ATUAL_DO_BANCO`). O `IF NOT EXISTS` cobre o banco de desenvolvimento que rodou a numeração antiga (versão 8 com os tokens e sem as tags): a garantia do fim do `migrar()` cria `tags_cadastro` se faltar e a 009 reaplica sem erro.

```sql
CREATE TABLE IF NOT EXISTS mcp_tokens (
  id            TEXT PRIMARY KEY,
  nome          TEXT NOT NULL,
  token         TEXT NOT NULL UNIQUE,
  criado_em     TEXT NOT NULL,
  ultimo_uso_em TEXT,
  revogado_em   TEXT
);
CREATE INDEX IF NOT EXISTS idx_mcp_tokens_ativos ON mcp_tokens (revogado_em);
CREATE TABLE IF NOT EXISTS mcp_config (
  chave TEXT PRIMARY KEY,
  valor TEXT NOT NULL
);
```

* Revogar grava `revogado_em` (não apaga), para a ponte distinguir "revogado" de "desconhecido" na mensagem; a lista mostra só `revogado_em IS NULL`.
* Unicidade de nome entre ativos fica no Rust (comparação sem caixa e sem acento), não em índice, porque o SQLite não normaliza acento.
* Sem trigger de histórico: token não é dado do usuário e não deve ir para `lacos_historico`.
* `ultimo_uso_em` só é gravado se o valor atual tiver mais de 60 segundos (RN-08), para não escrever a cada chamada.

## 5. Riscos e como cada fatia prova que não quebrou

| Risco | O que quebra em silêncio | Prova |
|---|---|---|
| Ferramenta Rust diverge da Node | IA cria laço com recorrência ou pasta diferente conforme o cliente | casos de `mcp/contrato/casos/` rodando nos dois lados (CA-12) |
| `stdio` em executável de subsistema GUI | Claude Desktop abre a ponte e não recebe nada | teste manual na fatia 5 com `echo '{...}' \| lembretes.exe --mcp-ponte`; **a confirmar**. Plano B: `AttachConsole` não serve (é pipe); se os handles herdados não chegarem, gerar um `lembretes-ponte.exe` de console mínimo no mesmo bundle, medindo o tamanho |
| Ponte disparando a instância única ou abrindo janela | segundo mural aparece ou a ponte encerra o app aberto | `main.rs` desvia antes do builder; teste da fatia 5 com o app aberto |
| Servidor HTTP segura a thread ao desligar | revogar o último token não fecha a porta | `tiny_http::Server::unblock` no desligar; CA-04 em teste de integração |
| Escrita concorrente app e ponte | `database is locked` na IA | `busy_timeout` igual ao do app na conexão da ponte; caso de contrato com escrita simultânea |
| Gravar config de terceiro estraga o arquivo | Claude Desktop ou Codex deixam de abrir outros servidores | backup sempre, gravação atômica (arquivo temporário e renomear), testes com arquivo existente, vazio, inválido e com outra entrada (CA-06 a CA-08) |
| Executável passa de 15 MB | quebra regra do produto | medir `lembretes.exe` de release no fim da fatia 2 e da fatia 3 (CA-13) |
| Tela entra no boot | boot passa de 120 KB | `npm run medir:boot` na fatia 4 |
| Token vazando para a sincronização | token sobe para a conta web | teste de `sincronizacaoService` e de `listar_para_sincronizar` |

## 6. Fatias

Cada fatia deixa o app funcionando e fecha sozinha. A ordem permite parar em qualquer ponto com valor entregue.

### Fatia 1 · Tokens no banco e no serviço, sem servidor e sem tela (menos de 1 hora)

Arquivos: `src-tauri/src/db.rs` (migração 009), `src-tauri/src/mcp/mod.rs`, `src-tauri/src/mcp/tokens.rs`, `src-tauri/src/lib.rs` (comandos `listar_tokens_mcp`, `criar_token_mcp`, `revogar_token_mcp`), `src/contracts/conectarIa.ts`, `src/services/conectarIaService.ts` e testes.

Pronto quando:
* `cargo test` passa com: migração 009 aplicada sobre banco na versão 8 (v0.14.0) e reaplicada sem erro, e banco de desenvolvimento na 008 antiga ganhando as tags sem perder token; criar dois tokens com nomes "Codex" e "codex" falha no segundo; revogar some da lista; token tem prefixo `lmb_` e 47 caracteres.
* `npm run test` passa com `validarNomeToken`, `montarComandoClaudeCode` e o serviço devolvendo `disponivel() === false` na web.
* `npm run check` passa inteiro.

### Fatia 2 · Servidor HTTP com autenticação e uma ferramenta de leitura

Arquivos: `src-tauri/Cargo.toml` (sem dependência nova: o `tiny_http` saiu na revisão porque não aceita prazo de leitura no socket, e o servidor usa `std::net::TcpListener` com thread por conexão e prazo de 5 s), `src-tauri/src/mcp/protocolo.rs`, `src-tauri/src/mcp/http.rs`, `src-tauri/src/mcp/ferramentas.rs` (só `resumo_vencimentos_hoje` e `entender_lembretes`), `mcp/contrato/guia-agente.md` extraído do `servidor.ts`, `lib.rs` (liga no `setup` se houver token; `estado_servidor_mcp`, `definir_porta_mcp`; criar e revogar ligam e desligam).

Pronto quando:
* Dado um token ativo e o app aberto, quando roda `curl -s -X POST http://127.0.0.1:49872/mcp -H "Authorization: Bearer <token>" -H "Content-Type: application/json" -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'`, então a resposta lista as duas ferramentas.
* CA-02, CA-03, CA-04, CA-05 e CA-11 cobertos por teste de integração Rust que sobe o servidor numa porta livre.
* `claude mcp add --transport http ...` com o token e `claude mcp list` mostram `lembretes` conectado.
* `lembretes.exe` de release medido e abaixo de 15 MB, com o número anotado no `CLAUDE.md`.

### Fatia 3a · Ferramentas de leitura restantes com teste de contrato

`listar_lacos`, `listar_pastas` e as demais de leitura em `ferramentas.rs`; `mcp/contrato/casos/` e `mcp/contrato/ferramentas.json`; o Node passa a ler descrições e guia desses arquivos.

Pronto quando: os mesmos casos passam no `vitest` (Node) e no `cargo test` (Rust), e o teste que compara os dois `tools/list` passa para as ferramentas portadas.

### Fatia 3b · Ferramentas de escrita com teste de contrato

`criar_ou_atualizar_laco`, `atualizar_laco`, `desfazer_laco`, `reamarrar_laco`, `excluir_laco`, `criar_pasta`, `renomear_pasta`, `apagar_pasta`, `mover_laco_para_pasta`; evento de atualização das janelas depois de cada escrita.

Pronto quando: casos de contrato de escrita (incluindo `chaveExterna` repetida e recorrência no próximo ciclo) passam nos dois lados; CA-10 provado no app com `npm run tauri:dev`; `tools/list` idêntico ao do Node para as 13 ferramentas; executável medido de novo.

### Fatia 4 · Tela Conectar IA: tokens e estado do servidor

Depende do Caderno de Telas do `designer` (trilho CÓDIGO), por ser tela nova; o ponto de entrada nas configurações é decidido lá (P-01). Arquivos: `src/hooks/useConectarIa.ts`, `src/components/conectar-ia/` com carga sob demanda, ponto de entrada nas configurações, aviso do `/app` web.

Pronto quando: criar, copiar e revogar funcionam na tela com os estados do PRD; CA-14 passa; `npm run check` passa com `medir:boot` abaixo de 120 KB e `check:fronteiras` e `check:visual` limpos.

### Fatia 5 · Ponte `--mcp-ponte` e botão "Conectar ao Claude Desktop"

Arquivos: `src-tauri/src/main.rs`, `src-tauri/src/mcp/ponte.rs`, `src-tauri/src/mcp/clientes.rs` (parte Claude Desktop), comandos `previa_conexao_cliente_ia` e `conectar_cliente_ia`, botão e confirmação na tela.

Pronto quando: teste de `clientes.rs` com arquivo inexistente, vazio, inválido e com outro servidor (CA-06, CA-08); com o app fechado, enviar `initialize` e `tools/list` pela entrada padrão do `lembretes.exe --mcp-ponte` devolve as 13 ferramentas; token revogado devolve o erro de token revogado; CA-01 no Claude Desktop real.

### Fatia 6 · Botão "Conectar ao Codex" e comando do Claude Code

Começa verificando no `codex` instalado as chaves de servidor HTTP (item c, "a confirmar"). Arquivos: `clientes.rs` (parte Codex), comando do Claude Code na tela.

Pronto quando: CA-07 e CA-08 em teste; `codex mcp list` mostra `lembretes` depois do clique; CA-09 com o comando copiado da tela.

### Fatia 7 · Porta ocupada e documentação

Estado `PortaOcupada` na tela com troca de porta (RN-17), `docs/MCP.md` reescrito (HTTP, ponte e `stdio` antigo), mapa do `CLAUDE.md` atualizado (servidor oficial passa a ser `src-tauri/src/mcp/`).

Pronto quando: dado um processo segurando a 49872, quando o app abre, então a tela mostra "Porta ocupada" e, trocando para outra porta, o `curl` da fatia 2 responde na porta nova; `npm run check` passa.

## 7. Para o eng-revisor e o eng-teste

O critério da revisão é este documento: fronteiras da seção 2 citadas por regra, contratos da seção 3, migração da seção 4 e o "Pronto quando" de cada fatia. Fora isso, três pontos que a revisão confere em todo diff que tocar `src-tauri/src/mcp/`: nenhuma leitura de banco antes da checagem de token, nenhum token em log ou mensagem de erro, nenhuma consulta sem colunas explícitas.

## 8. A confirmar

1. Caminho do `claude_desktop_config.json` na instalação do Claude Desktop pela Microsoft Store (MSIX).
2. Chaves exatas do Codex para servidor HTTP (`url`, `http_headers`, `bearer_token_env_var`) e se a versão instalada ainda exige `experimental_use_rmcp_client`.
3. Se o `lembretes.exe` (subsistema GUI do Windows) recebe a entrada e a saída padrão herdadas quando iniciado pelo Claude Desktop; plano B na seção 5.
4. Versões de protocolo MCP aceitas pelos três clientes na data da implementação.
5. Peso real de `tiny_http` no executável (estimado em menos de 0,3 MB).
6. Nome do arquivo `.exe` e pasta de instalação atuais, para o `command` gravado (usa `current_exe()`, mas o updater não pode mudar esse caminho entre versões).
