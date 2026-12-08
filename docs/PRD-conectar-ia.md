# PRD · Conectar IA (MCP local por HTTP com token)

Produto: Lembretes (`hDZh1N0VkYdxcpXrZQ5C`). Versão do app na escrita: 0.11.1. Data: 07/12/2026.
Plano técnico: [plano-conectar-ia.md](plano-conectar-ia.md).

## 1. Problema

Hoje o MCP do Lembretes (`mcp/`) é um servidor `stdio` em Node, iniciado pelo cliente com `node mcp/iniciar.mjs` apontando para a pasta do código. Para usar, a pessoa precisa:

* ter Node instalado (o `node:sqlite` exige versão recente);
* ter a pasta do repositório no PC e editar à mão o JSON ou TOML de cada ferramenta de IA;
* aceitar que qualquer processo que inicie o servidor lê e escreve tudo, sem nenhuma chave que possa ser cortada depois.

Ou seja: só quem desenvolve o Lembretes consegue ligar a IA nele. Quem instalou o `.exe` não consegue.

## 2. Objetivo

Quem instalou o Lembretes no Windows liga o Claude Desktop, o Claude Code ou o Codex ao seu mural em menos de um minuto, sem instalar nada além do próprio Lembretes, e consegue cortar o acesso de uma ferramenta sem afetar as outras.

Sinal de sucesso: a pessoa cria o token, clica em "Conectar ao Claude Desktop", reinicia o Claude Desktop e pede "o que vence hoje no Lembretes?" com resposta correta, sem abrir arquivo de configuração nenhum.

## 3. Escopo

* Servidor MCP atendido pelo próprio Lembretes em `http://127.0.0.1` (Streamable HTTP), sem Node no PC do usuário.
* As mesmas ferramentas do MCP atual (14 desde a v0.14.0, com `listar_tags`) (`mcp/servidor.ts`), leitura e escrita, com o mesmo guia para o agente.
* Tokens nomeados, vários ao mesmo tempo, copiáveis sempre, com data de criação e de último uso, revogáveis um a um.
* Tela "Conectar IA" nas configurações do app do PC.
* Conexão em um clique para Claude Desktop e Codex (grava a config da ferramenta com confirmação e backup).
* Comando pronto para copiar para o Claude Code.
* Aviso no `/app` web de que a conexão se faz no app do PC.
* O modo `stdio` em Node continua funcionando para quem já usa.

## 4. Fora de escopo

* ChatGPT web ou app, e qualquer cliente que exija endereço público (decisão 1 do dono).
* Acesso de outro computador da rede: o servidor só escuta em `127.0.0.1`.
* Permissão por token (só leitura, só uma pasta): todo token lê e escreve (decisão 4).
* Expiração automática de token.
* MCP no celular ou na conta web.
* Remover o servidor Node `stdio` (fica; ver pendência P-04).

## 5. Regras de negócio

RN-01 · O servidor MCP só escuta em `127.0.0.1`. Nunca em `0.0.0.0` nem em IP da rede.

RN-02 · Toda requisição ao servidor exige `Authorization: Bearer <token>` de um token ativo. Sem token, token desconhecido ou revogado: resposta 401 sem corpo de dados.

RN-03 · O servidor liga junto com o app sempre que existir ao menos um token ativo, e desliga quando o último token ativo é revogado. Sem token ativo, a porta não fica aberta.

RN-04 · Criar o primeiro token com o app aberto liga o servidor na hora, sem reiniciar o app.

RN-05 · Revogar um token corta aquele token na próxima requisição (inclusive conexões já abertas), sem derrubar os outros tokens nem o servidor.

RN-06 · Todo token tem nome obrigatório de 1 a 40 caracteres, sem repetir entre os tokens ativos (caixa e acento não diferenciam). Sugestões prontas: "Claude Desktop", "Claude Code", "Codex".

RN-07 · O token fica guardado no PC e pode ser copiado de novo a qualquer momento enquanto estiver ativo. Token revogado some da lista e não pode ser reativado.

RN-08 · Cada token mostra data de criação e "último uso". Último uso é atualizado no máximo uma vez por minuto por token; nunca usado aparece como "Nunca usado".

RN-09 · Todo token acessa as mesmas ferramentas do MCP atual, leitura e escrita, com o mesmo comportamento (anti-duplicata por `chaveExterna`, histórico imutável, sincronia ao vivo com o mural aberto).

RN-10 · Escrita feita pela IA aparece no mural aberto sem recarregar, como acontece hoje com o MCP `stdio`.

RN-11 · "Conectar ao Claude Desktop" e "Conectar ao Codex" mostram antes o caminho do arquivo que será alterado e o que muda, e só gravam depois de a pessoa confirmar.

RN-12 · Antes de alterar um arquivo de configuração existente, o app grava uma cópia ao lado (`<arquivo>.lembretes-<AAAAMMDD-HHMMSS>.bak`). Se o arquivo não existe, ele é criado e não há backup.

RN-13 · A gravação só mexe na entrada `lembretes`. Outros servidores e chaves do arquivo continuam como estavam. Se já existe uma entrada `lembretes`, ela é substituída e a confirmação avisa isso.

RN-14 · Arquivo de configuração que não pode ser lido (JSON ou TOML inválido) não é sobrescrito: o app mostra o erro e o caminho, e oferece copiar o trecho para colar à mão.

RN-15 · Para o Claude Code o app não grava arquivo: mostra o comando `claude mcp add --transport http ...` já com endereço e token, pronto para copiar.

RN-16 · Depois de conectar o Claude Desktop ou o Codex, a tela avisa que é preciso reiniciar a ferramenta.

RN-17 · Porta preferida fixa (ver plano). Se estiver ocupada por outro programa, o servidor não liga, a tela mostra "Porta ocupada" e permite escolher outra porta; a troca de porta avisa que as conexões HTTP já gravadas (Codex, Claude Code) precisam ser refeitas.

RN-18 · No `/app` web, a seção "Conectar IA" só mostra o aviso de que a conexão com IA se faz no app do PC, com link para baixar o app. Nenhum token existe na conta web.

RN-19 · Tokens nunca saem do PC: não entram na sincronização da conta, não aparecem em log e não vão para o servidor de atualização.

RN-20 · Requisição vinda de navegador (cabeçalho `Origin` presente) ou com `Host` diferente de `127.0.0.1:<porta>` ou `localhost:<porta>` é recusada com 403, mesmo com token válido.

## 6. Telas e fluxo

A estrutura visual da tela é do `designer` no trilho CÓDIGO (Caderno de Telas). Abaixo, o conteúdo e o comportamento que a tela precisa ter.

### Tela "Conectar IA" (app do PC, dentro das configurações)

Regiões:

1. **Estado do servidor:** "Ligado em http://127.0.0.1:<porta>/mcp", "Desligado: crie um token para ligar" ou "Porta ocupada" com ação de trocar porta.
2. **Tokens:** lista com nome, criado em, último uso, ação Copiar e ação Revogar. Botão "Criar token" abre campo de nome com sugestões.
3. **Conectar uma ferramenta:** para cada token, ou escolhendo o token num seletor:
   * "Conectar ao Claude Desktop" (grava config, RN-11 a RN-14, RN-16);
   * "Conectar ao Codex" (idem);
   * "Claude Code": comando pronto com botão Copiar (RN-15).

Estados obrigatórios: sem token (vazio com convite para criar o primeiro), carregando, erro ao ler ou gravar, porta ocupada, confirmação antes de gravar config, sucesso com aviso de reiniciar, confirmação antes de revogar ("A ferramenta que usa este token perde o acesso agora").

### Fluxo principal (Claude Desktop)

1. Configurações → Conectar IA.
2. Criar token → nome "Claude Desktop" → token aparece na lista; servidor liga.
3. Conectar ao Claude Desktop → confirmação mostra o caminho do arquivo e que haverá backup → Confirmar.
4. Mensagem: "Pronto. Feche e abra o Claude Desktop."
5. Na IA, a pessoa pede algo do Lembretes; "último uso" do token passa a mostrar a data.

### Fluxo de revogar

1. Revogar no token "Codex" → confirmação → token some da lista.
2. A próxima chamada do Codex recebe 401; Claude Desktop e Claude Code seguem funcionando.
3. Se era o último token ativo, o estado do servidor passa a "Desligado".

### `/app` web

Seção "Conectar IA" com o aviso da RN-18 e nada mais.

## 7. Critérios de aceite

CA-01 · Dado um PC sem Node, quando a pessoa cria um token e conecta o Claude Desktop pela tela, então o Claude Desktop lista as 14 ferramentas do Lembretes e `resumo_vencimentos_hoje` responde com os mesmos laços do mural.

CA-02 · Dado o servidor ligado, quando uma requisição chega sem `Authorization`, com token inventado ou revogado, então a resposta é 401 e nenhum dado sai.

CA-03 · Dado dois tokens ativos, quando um é revogado, então o outro continua respondendo na mesma conexão, e o revogado recebe 401 na chamada seguinte.

CA-04 · Dado um único token ativo, quando ele é revogado, então a porta deixa de aceitar conexão em até 2 segundos; quando um token novo é criado, a porta volta a aceitar sem reiniciar o app.

CA-05 · Dado o app reiniciado com token ativo, então o servidor liga sozinho; sem token ativo, a porta fica fechada.

CA-06 · Dado um `claude_desktop_config.json` com outro servidor configurado, quando a pessoa conecta o Lembretes, então o outro servidor continua no arquivo, existe um `.bak` com o conteúdo anterior, e a entrada `lembretes` aponta para o executável instalado.

CA-07 · Dado um `config.toml` do Codex com outras seções, quando a pessoa conecta o Lembretes, então só a seção `[mcp_servers.lembretes]` é criada ou trocada e existe backup.

CA-08 · Dado um arquivo de config com JSON ou TOML inválido, quando a pessoa tenta conectar, então nada é gravado e a tela mostra o erro e o trecho para copiar.

CA-09 · Dado o comando copiado para o Claude Code e executado, então `claude mcp list` mostra `lembretes` conectado.

CA-10 · Dado um laço criado pela IA via HTTP com o mural aberto, então o cartão aparece no mural sem recarregar.

CA-11 · Dado uma requisição com cabeçalho `Origin: https://qualquer.site` e token válido, então a resposta é 403.

CA-12 · Para as 14 ferramentas, a mesma chamada feita ao servidor Node `stdio` e ao servidor do app devolve o mesmo resultado estruturado (teste de contrato comum).

CA-13 · O `lembretes.exe` de release continua abaixo de 15 MB e o boot do mural continua abaixo de 120 KB gzip.

CA-14 · No `/app` web, a seção Conectar IA mostra só o aviso, sem chamar nenhum comando nativo.

## 8. Pendências

P-01 · Ponto de entrada da tela nas configurações do PC (menu da barra superior, modal próprio ou aba de um modal existente): decide o `designer` no Caderno de Telas.

P-02 · Texto final dos avisos e confirmações: passa pela `escrita-interface`.

P-03 · Link de download do app no aviso do `/app` web: confirmar a URL pública vigente.

P-04 · Futuro do MCP Node `stdio`: fica congelado nesta iniciativa (só recebe a extração do guia para arquivo comum). Decidir depois se vira só documentação apontando para `lembretes.exe --mcp-ponte`.

P-05 · Itens técnicos "a confirmar" listados no plano (caminho do Claude Desktop instalado pela Microsoft Store, chaves exatas do Codex na versão instalada, stdio em executável de subsistema GUI).
