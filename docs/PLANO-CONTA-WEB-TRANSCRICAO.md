# Lembretes · plano de conta, web e transcrição

Decisões fechadas com o Maycon em 28/11/2026, numa grelha de duas rodadas. Cada fatia fecha sozinha; a revisão e o teste saem em par (1 e 2, 3 e 4, depois 5). Commit, deploy e release só com aval explícito.

## Decisões

| Frente | Decisão |
| --- | --- |
| Conta ativa | Fechar a tela inteira já feita na branch `ui/conta` (ver `PLANO-TELA-INICIAL-CONTA.md`) e reforçar o selo **Conectado** com e-mail, última sincronização e quantos computadores estão vinculados. |
| Domínio | `lembretes.maykcoisa.com.br` no Firebase Hosting. DNS do domínio fica no Registro.br; o dono cria os registros TXT e A que o Firebase pedir. |
| Site | Primeiro a página de download e novidades; depois o mural web no mesmo endereço. |
| Versão web | Mesmo código React. SQLite, notificação, atalho global e auto-update ficam atrás de uma camada de plataforma; na web os dados vêm do Firestore e exigem login. "Continuar neste computador" só existe no app. |
| Quem transcreve | Só contas liberadas, por uma lista de e-mails nas regras do Firebase. |
| Transporte | Fila pelo Firebase: o app ou o navegador sobe o áudio ao Storage, o notebook do dono busca, transcreve na GPU, grava o texto no Firestore e apaga o áudio. Notebook desligado, a fila espera. Nenhuma porta aberta, nenhum processamento em nuvem. |
| Entrada | Botão de microfone no compositor; arrastar arquivo de áudio usa o mesmo caminho das imagens. |
| Saída | O texto preenche o compositor para revisão. Se o compositor já fechou, vira um laço novo marcado como transcrito. O áudio nunca fica guardado. |
| Servidor | Transcritor à parte, só no notebook: abre com o Windows, fica na bandeja, Whisper turbo quantizado com CUDA (GTX 1050, 3 GB), pt-BR. Acesso à fila por conta de serviço guardada só no notebook, fora do git. |
| Limite | 2 minutos por áudio. |

## Fatias

1. **Conta.** Fechar `ui/conta`: selo Conectado reforçado, `npm run check` com conta habilitada, conferência visual clara e escura, login no emulador.
2. **Domínio e landing.** Página de download (último `.exe` da release do GitHub) e novidades do `CHANGELOG.md`, servida pelo Firebase Hosting. Sem deploy até o aval; o DNS no Registro.br é do dono.
3. **Mural web.** Camada de plataforma (Tauri ou web), dados no Firestore, login obrigatório, recursos só do Tauri escondidos. Publicada em `lembretes.maykcoisa.com.br/app`.
4. **Transcritor.** Coleção de fila, regras com a lista de liberados, limpeza do áudio, serviço no notebook com Whisper e CUDA.
5. **Microfone.** Botão no compositor (app e web), estados "na fila" e "transcrevendo", recusa acima de 2 minutos, texto de volta ao compositor.

## Pendências

- Endereço do mural web (`/app` ou raiz com a landing em `/`): decide o dono na fatia 3, recomendação `/app`.
- Projeto Firebase de produção já existe no `.env`; confirmar que o plano gratuito cobre Hosting e Storage da fila (cobre no volume previsto).
