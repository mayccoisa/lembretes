# Plano · usabilidade do mural (ordem, tags e voz)

Pedido do dono em 30/11/2026: melhorar a usabilidade com tags, ordem definida pelo usuário e gravação de áudio. Ele liberou seguir sem entrevista, com as recomendações. Este arquivo registra as decisões que o agente tomou sozinho, para o dono conferir e reverter o que não quiser.

Critério de desempate: a frase-guia do `CLAUDE.md` (capturar em segundos, sem peso de projeto).

Nada foi commitado. As mudanças das fatias ficam na árvore de trabalho da branch `ui/conta`, separadas dos 6 arquivos do site que já estavam modificados antes (`docs/PUBLICAR-SITE.md`, `package.json`, `scripts/build-site.mjs`, `scripts/dev-site.mjs`, `site/estilo.css`, `site/index.html`).

## Fatia 1 · ordem manual

| # | Decisão | Por quê |
| --- | --- | --- |
| O-1 | Campo novo `ordem: string` com índice fracionário (chave base 62 gerada entre duas vizinhas, função pura em `src/contracts/`). | Mover um cartão regrava só ele: barato no SQLite, no Firestore e no MCP, e sem conflito de sincronia em massa. |
| O-2 | Cartão sem `ordem` (legado, outra máquina, MCP antigo) recebe chave numa normalização única, na ordem que o usuário já via. | Ninguém abre o app e encontra o mural embaralhado. |
| O-3 | Cartão novo entra no topo do seu grupo. | Igual ao comportamento atual e ao Keep. |
| O-4 | Editar não muda mais a posição no modo "Minha ordem". | Era o maior atrito: o mural mexia sozinho. |
| O-5 | Seletor de ordem com três opções: Minha ordem (padrão), Mais recentes, Data do lembrete (sem data vai para o fim). Preferência local por máquina. | Cobre os três jeitos comuns de olhar a lista sem virar painel de configuração. |
| O-6 | Arrastar e soltar só no modo "Minha ordem", com pointer events próprios (limiar de 6 px separa clique de arrasto), sem biblioteca. | Orçamento de boot: 102 de 120 KB. |
| O-7 | Arrastar de "Outros" para "Fixados" fixa; o contrário desafixa. | Mesmo gesto do Keep. |
| O-8 | Teclado: com o cartão em foco, Alt+setas move uma posição, com anúncio em `aria-live`. | Arrastar não pode ser o único caminho (acessibilidade). |
| O-9 | Aba "Desfeitos" continua por data de conclusão, sem ordem manual. | É histórico, não fila de trabalho. |

## Fatia 2 · tags

| # | Decisão | Por quê |
| --- | --- | --- |
| T-1 | Campo `tags: string[]`, normalizadas: minúsculas, sem espaço nem símbolo ("casa nova" vira `casanova`, regra única em `interpretarVoz.ts`), até 24 caracteres, até 5 por cartão. Comparação ignora acento. | Evita "Mercado", "mercado" e "mércado" como três tags. |
| T-2 | Digitar `#mercado` no título ou no texto vira tag ao amarrar ou salvar, e a palavra sai do texto. Enquanto digita, o chip já aparece como prévia. | Captura em segundos, sem abrir menu (padrão Todoist e Bear). |
| T-3 | Também dá para adicionar e tirar tag por um campo com sugestão das tags existentes, no compositor e no modal de edição. | Quem não conhece o `#` também consegue. |
| T-4 | Chips neutros (fundo e texto, sem cor própria). Cor continua sendo a fita. | Não competir com a fita nem criar segunda paleta. |
| T-5 | Barra de filtro com as tags em uso, uma tag ativa por vez, combinável com "Hoje" e com a busca. | Filtro de um clique; múltipla escolha fica para depois se fizer falta. |
| T-6 | Gerenciar tags (renomear e apagar em todos os cartões) num popover da barra de filtro. | Sem isso a lista de tags apodrece. |
| T-7 | Busca encontra por tag; MCP aceita, devolve e filtra por tag. | O MCP é canal oficial de criação. |

## Fatia 3 · retorno na gravação e microfone na edição

| # | Decisão | Por quê |
| --- | --- | --- |
| A-1 | Medidor de nível da voz durante a gravação (Web Audio `AnalyserNode`). | O usuário sabe que o microfone está captando. |
| A-2 | Aviso visual nos últimos 15 s do limite de 2 min. | Hoje o corte é seco. |
| A-3 | Botão Cancelar e Esc descartam a gravação sem enviar. | O serviço já tem `cancelar`, falta na tela. |
| A-4 | Microfone também no modal de edição, acrescentando o texto ao fim. | Completar um lembrete por voz. |

## Fatia 4 · voz sem abrir o mural

| # | Decisão | Por quê |
| --- | --- | --- |
| A-5 | Atalho global de voz, padrão `Ctrl+Alt+M`, configurável no mesmo modal do atalho atual. Aperta para gravar, aperta de novo para parar. | Alternar é mais confiável que segurar tecla em atalho global no Windows. |
| A-6 | Clique longo (400 ms) no dedo flutuante também grava; soltar para. | Para quem usa o mouse. |
| A-7 | O laço nasce sozinho quando o texto chega, pelo caminho que já existe para compositor fechado (`canalOrigem` "Transcrito por voz"). | Não reinventa o fluxo. |
| A-8 | O dedo mostra o estado (gravando, na fila) enquanto isso. | Sem retorno, o usuário não sabe se gravou. |

## Fatia 5 · voz preenche campos

| # | Decisão | Por quê |
| --- | --- | --- |
| A-9 | Interpretação local e pura do texto transcrito: "amanhã às 9", "hoje às 15h", "segunda às 10", "dia 5" viram `lembrarEm`; "tag mercado" ou "hashtag mercado" viram tag; "lista: pão, leite" vira checklist. | Sem nuvem, coerente com a decisão de transcrever no notebook. |
| A-10 | O que foi entendido aparece como chips no compositor, cada um com desfazer. | Interpretação errada não pode sair escondida. |

## Fora deste plano, decisão do dono

- Guardar o áudio como anexo do laço (hoje o áudio é apagado depois da transcrição, por privacidade e custo de Storage).
- Filtro com várias tags ao mesmo tempo.
- Documentar os componentes novos no DS do hub (o token do hub dá 403 para o Lembretes).

## Relatório da rodada (01/12/2026)

Tudo implementado na árvore de trabalho da `ui/conta`, sem commit. Régua: `npm run check` verde (186 testes, fronteiras, traço, visual, build) e `cargo check` verde. Boot em **109,7 KB gzip** (teto 120): os modais, o dedo flutuante, o campo de tags e o intérprete de voz passaram a carregar sob demanda.

Conferido no navegador (`npm run dev`, armazenamento local): `#tag` digitada vira prévia e depois tag ao amarrar; barra de filtro por tag; arrastar reordena; editar não muda a posição; Alt+setas move e anuncia "Movido para a posição 3 de 4" mantendo o foco; o modal de edição abre com campo de tags e microfone. Corrigido na conferência: o arrasto selecionava o texto dos cartões.

Decisões tomadas pelos agentes além do plano:
- "Mais recentes" ordena por criação, não por edição (mover regrava `updatedAt`).
- Na primeira abertura, cada laço antigo é regravado uma vez para ganhar posição (uma escrita por laço na sincronia).
- Tag junta as palavras (`casanova`), regra única com a voz.
- "às 3" sem período vira 15h (horas de 1 a 5).
- A gravação pelo atalho roda na janela do dedo flutuante; `Ctrl+Alt+L` é recusado como atalho de voz.
- O seletor de ordem reusa o `AlternadorAba` (semântica de abas), porque o repositório não tem select de 32px.

Para o dono testar no app de verdade (`npm run tauri:dev`), porque só se prova com microfone e janela nativa:
- `Ctrl+Alt+M` registra, grava e para; pedido de permissão do microfone, inclusive com o dedo oculto no modo barra.
- Clique longo no dedo grava; clique curto e arrasto continuam iguais.
- Falar "amanhã às 9 tag mercado" e ver a linha "Entendi:" com desfazer.
- Medidor de nível com microfone real (ganho estimado, sem calibração).

Pendências conhecidas:
- Sem zona de soltar quando "Outros laços" está vazia (não dá para desafixar arrastando nesse caso).
- Gravação muito curta é enviada mesmo assim; o dedo não oferece "tentar de novo" após erro.
- Clicar fora do modal durante a gravação salva e fecha, e a gravação continua.
- O círculo do lacinho no canto do mural web fica por cima da barra de tags quando a página rola (já acontecia com os cartões).
- Componentes novos (`CampoTags`, `BarraTags`, `EntendiFala`, `MuralOrdenavel`) não foram documentados no DS do hub (token dá 403 para o Lembretes).
