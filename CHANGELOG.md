# Changelog

Todas as mudanças relevantes para quem usa o **Lembretes** ficam registradas aqui.

## [Não lançado]

### Adicionado
* **Falar em vez de digitar:** para contas liberadas, o botão **Falar** no compositor grava até 2 minutos, com o tempo à vista, e o texto transcrito entra no compositor para você revisar. Também dá para arrastar um arquivo de áudio, como se faz com uma imagem. Se o compositor já fechou quando o texto voltar, ele vira um laço novo marcado como *Transcrito por voz*. O áudio é apagado assim que a transcrição termina.
* **Lembretes no navegador:** o mural abre em lembretes.maykcoisa.com.br/app. Entre com a sua conta e os laços, fixados e imagens coladas aparecem do mesmo jeito que no app do computador, sincronizados pela conta. No navegador não há bolinha flutuante, atalho global nem aviso do Windows.
* **Tela inicial de conta:** na primeira abertura, escolha entre **Entrar**, **Criar conta** ou **Continuar neste computador**, numa tela própria que ocupa a janela. A recuperação de senha acontece no mesmo fluxo.
* **Conta ativa à vista no mural:** ao lado de **Conectado** aparece o estado da sincronização em linguagem simples, como "Sincronizado há 2 min", "Sincronizando" ou "Sem conexão", e o painel da conta mostra o e-mail e lembra que tudo continua salvo neste computador quando a conexão cai.

### Corrigido
* A sincronização volta a tentar sozinha quando a conexão retorna depois de uma falha.

## [0.5.0] · 2026-11-25

### Adicionado
* **Conta por e-mail e senha:** crie uma conta na opção **Conta** do mural ou recupere o acesso pelo próprio aplicativo.
* **Sincronização entre computadores:** entre com a mesma conta e ative a sincronização em cada computador. Lembretes, checklists e imagens acompanham a conta. Os dados continuam disponíveis no computador durante falhas de conexão.
* **Importação dos lembretes existentes:** ao ativar a sincronização, o app cria uma cópia de segurança do banco local e inclui os lembretes que você já tinha, com os anexos.

## [0.4.1] · 2026-11-25

### Corrigido
* **Mural vazio ao reabrir o app:** às vezes, logo depois de fechar e reabrir, o mural aparecia vazio (Ativos 0) mesmo com laços salvos, e só voltava ao normal na abertura seguinte. Os dados nunca se perderam; a tela pedia a lista antes de o banco estar pronto. Agora as janelas só abrem com o banco pronto, e a primeira leitura tenta de novo se falhar.

## [0.4.0] · 2026-11-25

### Adicionado
* **Ctrl+Alt+L abre o app mesmo fechado:** o atalho da área de trabalho guarda a tecla, então ela abre o Lembretes de qualquer lugar. Com o app já aberto, traz o mural para frente pronto para amarrar um laço novo, sem abrir uma segunda cópia.
* **Contador na bolinha:** o número de lembretes de hoje somados aos vencidos aparece no canto da bolinha, vermelho quando algum já passou do horário e neutro quando só há lembretes do dia.

### Melhorado
* **Bolinha flutuante no estilo vidro:** a bolinha lê a cor logo em volta dela e fica um passo mais clara sobre telas escuras ou mais escura sobre telas claras, com borda fina e o lacinho sempre em contraste. Ao passar o mouse o tom muda, e no clique ela afunda um pouco.

## [0.3.0] · 2026-11-19

### Adicionado
* **Servidor MCP oficial (`mcp/iniciar.mjs`):** integração direta via `stdio` para que agentes de IA entendam o produto sozinhos (`entender_lembretes`), analisem canais externos e criem ou atualizem lembretes recorrentes com proteção anti-duplicata (`chaveExterna` + `canalOrigem`) e atualização em tempo real na tela aberta.
* **Lembretes recorrentes inteligentes:** suporte a repetição diária, seg a sex (dias úteis), semanal, mensal ou a cada `N` horas/dias. Ao desfazer um laço recorrente hoje, ele sai da visão de hoje (ficando consultável na aba **Próximos**) e retorna automaticamente para **Ativos** quando o próximo ciclo chega.
* **Notificações de vencimentos do dia:** botão **Hoje (N)** no topo com painel dedicado, faixa de foco rápido (*Filtrar só hoje*) e notificação nativa do Windows avisando quantos lembretes vencem hoje.

## [0.2.0] · 2026-11-19

### Adicionado
* **Atualização automática integrada:** verifica novas releases automaticamente ao abrir o app e também pelo botão de versão no topo. Ao encontrar nova versão, pede confirmação, baixa com barra de progresso real, instala sozinho, reinicia e exibe a modal com as melhorias da versão.
* **Escolha entre bolinha flutuante e barra de ferramentas:** novo ícone circular lavanda com traço fino monoline (`1.4px`) e seletor para manter o atalho flutuando na tela ou recolhido apenas dentro da barra de ferramentas do Windows 11.
* **Auto-save estilo Google Keep:** digitar um laço ou editar um existente salva automaticamente ao clicar fora ou pressionar `Esc`.

### Melhorado
* **Blindagem total contra perda de dados:** persistência de rascunho a cada tecla com resgate automático na abertura, SQLite em modo `WAL` + `synchronous = FULL`, histórico imutável `lacos_historico` via triggers e backup automático em `backups/lembretes-ultimo.db`.

## [0.1.0] · 2026-11-19

### Adicionado
* **Mural estilo Google Keep no Windows:** criação rápida de laços com título opcional, texto livre ou checklist marcável direto no card, 6 cores semânticas de fita, fixação no topo (*pin*), busca instantânea e temas claro e escuro.
* **Anexo rápido de imagem:** colagem direta de prints da área de transferência (`Ctrl+V`), arrastar e soltar arquivo ou seleção pelo explorador, com visualização ampliada.
* **Animação do laço se desfazendo:** conclusão interativa clicando ou puxando a ponta da fita no canto do card, com física fluida, partículas na cor da fita, som sutil opcional (desligável) e aba **Desfeitos** com opção de **Reamarrar**.
* **Bandeja do sistema, atalho global e alertas:** ícone na bandeja do Windows, atalho global `Ctrl+Alt+L` para amarrar novo laço e notificação nativa para lembretes com data e hora.
* **Armazenamento 100% local:** banco SQLite local (`rusqlite`) + pasta local de imagens, com versionamento de sincronização pronto para a futura versão mobile.
