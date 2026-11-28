# Lembretes · plano para a tela inicial de conta

## Pedido e resultado esperado

Maycon quer uma tela inicial de verdade, ocupando a janela do Lembretes, com uma experiência focada e bem acabada para **Entrar** e **Criar conta**. A revisão atual colocou o formulário em um diálogo sobre o mural. Ela resolveu a hierarquia e o indicador de conta conectada, mas o formulário de entrada precisa passar para uma tela dedicada.

O resultado esperado é abrir o app pela primeira vez e entender, de imediato, que a mesma conta reúne os lembretes e as imagens nos dois computadores. A tela também oferece **Continuar neste computador**, mantendo o uso local disponível.

## Fluxo proposto

| Situação | Comportamento |
| --- | --- |
| Primeira abertura do mural, sem sessão ou escolha local anterior | Mostrar a tela de boas-vindas com **Entrar**, **Criar conta** e **Continuar neste computador**. Aguardar a restauração da sessão antes de decidir entre boas-vindas e mural. |
| Entrar ou criar conta | Usar a mesma composição de tela inteira, com formulário próprio para cada ação. Após autenticar, abrir o mural e mostrar **Conectado**. |
| Esqueci a senha | Abrir a etapa de recuperação no mesmo fluxo, reaproveitar o e-mail digitado e mostrar confirmação de envio. Oferecer volta ao formulário de entrada. |
| Continuar neste computador | Abrir o mural e lembrar a escolha neste perfil do Windows. O botão **Entrar** no cabeçalho abre a tela dedicada quando a pessoa quiser usar uma conta. |
| Sessão já restaurada ou boas-vindas já concluídas | Abrir direto no mural. Depois de sair da conta, manter o mural acessível e voltar a mostrar **Entrar** no cabeçalho. |
| Conta conectada no mural | Manter o indicador **Conectado**. Ao clicar, mostrar e-mail, estado da sincronização, ações de recuperação e **Sair da conta** no painel de conta existente. |
| Conta conectada, dispositivo ainda sem vínculo | Oferecer **Ativar sincronização** separadamente. O clique é o momento em que o backup é criado e os dados locais são incluídos na conta. |
| Widget, bandeja ou atalho de captura rápida | Preservar a captura imediata. A abertura explícita para criar um lembrete deve conseguir focar no compositor mesmo se as boas-vindas estiverem disponíveis. |
| Build sem configuração de conta | Abrir o mural local normalmente. |

O mobile, as regras do Firebase e os critérios de conflito na sincronização ficam fora desta entrega. O foco é o fluxo de entrada e a apresentação da conta.

## Direção visual

Use a janela inteira, com uma composição editorial simples. Em janelas largas, uma área de marca apresenta o lacinho e a frase curta **Seus lembretes vão com você**. A segunda área contém o formulário e sua ação principal. Em janelas estreitas, empilhe a marca e o formulário e reduza a área decorativa. O caminho principal precisa continuar visível e a composição deve rolar em janelas baixas.

Para a marca, reaproveite o lacinho do mural e os fundos semânticos do Lembretes. A identidade pode vir de uma composição maior com o elemento que o app já tem. Use tipografia clara, bom espaço entre os grupos e uma ação primária por etapa. Reutilize `Botao`, `CampoTexto` e os tokens de tema atuais. As ações secundárias precisam continuar legíveis e fáceis de encontrar.

Cubra claro e escuro, e-mail longo, senha visível ou oculta, autenticação em andamento, credenciais recusadas, falha de rede e recuperação enviada. O foco inicial deve ir para o e-mail ao abrir o formulário. **Voltar ao mural** aparece quando a pessoa entrou no fluxo por escolha própria dentro do mural. Nesse caso, Esc também volta e devolve o foco ao botão **Entrar**.

## Por onde continuar no código

Use a cópia `C:\proj\producthub\worktrees\lembretes-firebase`, branch `ui/conta`. A base publicada é a v0.5.0, commit `c38edf9`. A revisão visual anterior está no working tree, sem commit. Leia `AGENTS.md` e `CLAUDE.md` antes de editar. Preserve esse diff ao retomar ou, se a outra IA estiver em outra máquina, transfira também o diff da branch de trabalho. A tag publicada por si só não inclui essa revisão.

| Arquivo | O que aproveitar |
| --- | --- |
| `src/App.tsx` | Ponto de entrada do mural, detecção da janela do widget, configuração de disponibilidade da conta e montagem do cabeçalho. Definir a escolha entre boas-vindas, formulário e mural nesse nível de fluxo. |
| `src/components/mural/ContaNoMural.tsx` | Botão que muda de **Entrar** para **Conectado**, iniciais da conta e indicador real da sincronização. Usar o mesmo estado de sessão na entrada e no cabeçalho. |
| `src/components/mural/PainelConta.tsx` | Textos e estados dos formulários, alternância de visibilidade da senha e painel conectado. Extrair o formulário para a tela dedicada e manter o painel de conta conectado no mural. |
| `src/hooks/useConta.ts` | Reutilizar autenticação, criação, recuperação e mensagens de erro. Evitar manter dois estados concorrentes de sessão para a tela inicial e o mural. |
| `src/hooks/useSincronizacao.ts` | Usar o controlador atual com uma única instância no mural nativo. Manter vínculo e sincronização como ações distintas de autenticar. |
| `src/hooks/useLacos.ts` | Preservar a assinatura dos lembretes e o gatilho de foco no compositor. Confirmar que a nova tela não intercepta o atalho de captura. |
| `src/components/ui/Botao.tsx` e `src/theme/tokens.css` | Reaproveitar a ação de contraste já criada na revisão e os tokens dos dois temas. As fronteiras do produto mantêm serviços fora dos componentes e controles de 32 px. |

## Ordem de implementação

1. Separar a decisão de entrada do mural, com restauração da sessão e uma preferência persistente para quem já completou as boas-vindas ou escolheu continuar localmente. Proteger o caminho do widget e da captura rápida.
2. Montar o shell de conta em tela inteira e reutilizar os formulários. Ligar **Entrar** no mural ao novo fluxo e preservar o painel da conta conectada.
3. Revisar visualmente no navegador e no Windows, testar o fluxo com Firebase emulado e rodar a régua do produto. A revisão anterior passou nos testes e no build. O navegador automatizado não abriu a prévia naquela rodada, então ainda falta evidência visual.

## Checklist de execução e retomada

- [x] Confirmar o ponto de partida. A cópia está na branch `ui/conta`, sobre `c38edf9`, com o diff anterior da conta presente no working tree.
- [x] Separar a regra de abertura. `entradaConta.test.ts` confirmou restauração, sessão conectada, escolha local e prioridade da captura sobre o formulário.
- [x] Integrar abertura e captura ao mural. `ContaNoMural.test.tsx` confirmou que o pedido de captura tira o formulário da frente e devolve o mural com o compositor.
- [x] Implementar boas-vindas, entrada, criação de conta e recuperação em tela inteira. Os testes de componente confirmaram as etapas e a preferência de continuar neste computador ao reabrir.
- [x] Manter a conta conectada no mural e separar autenticação de sincronização. Os testes confirmaram o indicador, o estado de erro e que o vínculo só é acionado pelo botão **Ativar sincronização**.
- [x] Testar a navegação e o foco no DOM. Os testes confirmaram foco no campo de e-mail, visualização de senha, recuperação, retorno com Esc e restauração do foco no botão do mural.
- [x] Concluir `npm run check` com a conta habilitada e registrar o peso inicial. Em 28/11/2026: 33 testes aprovados e 1 pulado (integração do Firebase, depende do emulador), fronteiras, traço e visual sem violação, build limpo. Boot de **103,0 KB gzip** (95,4 KB JS + 7,3 KB CSS + 0,3 KB HTML) com a conta ligada; o Firebase Auth fica no chunk tardio `FluxoConta` (44,4 KB gzip), fora do boot.
- [x] Reforçar o indicador **Conectado** (fatia 1 da conta web). Um selo separado do botão mostra a sincronização em linguagem humana (`src/contracts/statusSincronizacao.ts`), o painel traz o e-mail e o aviso de "tudo salvo neste computador" sem conexão, e o motor volta a tentar quando a conexão retorna. A contagem de computadores vinculados ficou de fora: o modelo atual só grava `usuarios/{uid}/lembretes` e contar computadores exige coleção e regra novas no Firestore.
- [x] Conferir aparência no navegador (1366x768) nos temas claro e escuro: boas-vindas, criar conta, entrar, recuperação e mural com **Conectado**. Criação de conta e saída validadas no emulador de autenticação com conta fictícia.
- [ ] Conferir o selo de sincronização no app nativo (no navegador não há SQLite, então o selo não aparece) e a captura por atalho global e widget no Windows com perfil temporário.

**Ponto de retomada (28/11/2026):** falta só a conferência no app nativo (`npm run tauri:dev`) com o emulador: selo em "Sincronizando", "Sincronizado há N min" e "Sem conexão" com o cabo desligado. Antes disso, a tela inteira está em `src/components/conta/` e o mural conserva o painel conectado. A preferência local usa `src/services/preferenciaEntradaConta.ts`; a tela inicial e o mural compartilham `useEntradaConta.ts`. A prévia Vite iniciou, mas o Chrome automatizado não abriu a página. A próxima verificação visual deve usar um perfil temporário, com o emulador de autenticação habilitado. Nenhuma ação em produção foi necessária nesta etapa.

## Critérios para dar por pronto

- Em uma instalação sem sessão, **Entrar** e **Criar conta** abrem experiências dedicadas na janela inteira. **Continuar neste computador** chega ao mural em um clique.
- No fluxo de conta, Tab tem ordem natural, os campos têm rótulo, erros são anunciados e a formatação funciona em janelas estreitas, com temas claro e escuro.
- O mural mostra **Conectado** depois do login e após reabrir com sessão válida. Conta conectada e sincronização em dia aparecem como estados distintos.
- Entrar ou criar conta não envia os lembretes. Ativar a sincronização ainda cria o backup e importa os lembretes e anexos existentes com o fluxo da v0.5.0.
- Uma pessoa que escolhe o modo local consegue reabrir, criar e editar lembretes. Widget, atalho global e captura rápida continuam funcionais. O fluxo pode ser testado com um perfil temporário e uma conta fictícia.
- A régua `npm run check` passa com a configuração de conta habilitada. O peso inicial continua abaixo do teto de 120 KB gzip. O agente registra a verificação visual e os cenários que conseguiu testar.

A próxima etapa é implementar a tela inicial na branch de trabalho, reaproveitando a revisão anterior. Trate a publicação como uma etapa separada.
