# Publicar o site lembretes.maykcoisa.com.br

Fatia 2 do `PLANO-CONTA-WEB-TRANSCRICAO.md`. O site é HTML e CSS estáticos em `site/`, gerados em `site/dist` por `npm run site:build`, e servidos pelo Firebase Hosting do mesmo projeto do app. **Deploy só com aval explícito do dono.**

## O que existe no repositório

| Peça | Caminho |
| --- | --- |
| Página e estilo | `site/index.html`, `site/estilo.css` |
| Build (lê `CHANGELOG.md` e injeta Novidades) | `scripts/build-site.mjs` |
| Capturas reais com dados fictícios | `site/capturas/` |
| Servidor local de conferência (porta 4180) | `scripts/dev-site.mjs` |
| Configuração do Hosting | chave `hosting` em `firebase.json` (pasta `site/dist`, `cleanUrls`, cache de 7 dias para assets e 5 minutos para HTML) |

```bash
npm run site:build   # gera site/dist
npm run site:build:publico  # gera apenas a página pública e os assets
npm run site:dev     # gera e serve em http://localhost:4180
```

O botão **Baixar para Windows** aponta para `https://github.com/mayccoisa/lembretes/releases/latest/download/lembretes.exe`. Funciona enquanto toda release publicar o asset com o nome `lembretes.exe` (é assim da v0.2.0 à v0.5.0). Se o nome mudar, o link quebra: ajustar em `site/index.html`.

Novidades mostra as 3 versões mais recentes do `CHANGELOG.md` no momento do build. O download e o link da versão mais recente acompanham as releases do GitHub automaticamente. Gere e publique o site de novo para atualizar o histórico local.

## Passo a passo do domínio (dono)

1. **Confirmar o projeto.** No terminal, na raiz do repositório: `firebase use` deve mostrar o projeto de produção do Lembretes. Se não mostrar, `firebase use --add` e escolher o projeto.
2. **Ativar o Hosting.** No console do Firebase, menu **Hosting**, clicar em **Começar** e avançar as telas (a configuração já está no `firebase.json`; não rodar `firebase init`, que sobrescreve o arquivo).
3. **Primeiro deploy (com aval).** `npm run site:build` e depois `firebase deploy --only hosting`. O site fica no endereço padrão `https://<projeto>.web.app` para conferir antes do domínio.
4. **Adicionar o domínio.** Em **Hosting**, **Adicionar domínio personalizado**, digitar `lembretes.maykcoisa.com.br`, deixar desmarcado o redirecionamento e avançar.
5. **Verificação de propriedade.** O Firebase mostra um registro **TXT**. No Registro.br: **Meus domínios**, `maykcoisa.com.br`, **Editar zona** (zona DNS do Registro.br), **Nova entrada**:
   * Tipo `TXT`, nome `lembretes`, valor exatamente o texto que o Firebase mostrou (começa com `hosting-site=`).
   * Salvar e voltar ao console para clicar em **Verificar**. A propagação leva de minutos a algumas horas.
6. **Apontar o subdomínio.** Depois da verificação, o Firebase mostra os registros de destino. Criar no Registro.br exatamente o que ele pedir:
   * Se pedir **A**: tipo `A`, nome `lembretes`, valor o IP mostrado (um registro por IP, se vierem dois).
   * Se pedir **CNAME**: tipo `CNAME`, nome `lembretes`, valor o destino mostrado (termina em `.web.app.` ou similar).
   * Apagar qualquer registro `A`, `AAAA` ou `CNAME` antigo com o nome `lembretes`, senão o certificado não sai.
7. **Certificado.** O Firebase emite o HTTPS sozinho depois que o DNS propaga; o status passa de **Pendente** para **Conectado** em até 24 horas.

## Mural web em /app (ativo)

O mural roda no navegador em `lembretes.maykcoisa.com.br/app`; a landing continua na raiz.

1. `npm run web:build` gera o mural com base `/app/` em `dist-web/` (`vite build --mode web`). O `npm run site:build` já roda esse passo e copia `dist-web/` para `site/dist/app/`.
2. `firebase.json`, na chave `hosting`, tem o rewrite ativo: `{ "source": "/app/**", "destination": "/app/index.html" }`.
3. `ABRIR_NO_NAVEGADOR` está `true` em `scripts/build-site.mjs`: o botão **Abrir no navegador** aparece ao lado do download, apontando para `/app`.

**Passo do dono antes do primeiro deploy:** no console do Firebase, em **Authentication > Settings > Authorized domains**, adicionar `lembretes.maykcoisa.com.br`. Sem isso o login do mural web falha no domínio próprio (o domínio `*.web.app` já vem autorizado).

Na web a conta é obrigatória: os laços e anexos vêm do Firestore e do Storage da conta (`usuarios/{uid}/lembretes`), as mesmas coleções que o app sincroniza, sem regra nova. Widget, atalho global, bandeja, atualização automática e aviso nativo do Windows não existem no navegador.

## Comando de deploy

```bash
npm run site:build
firebase deploy --only hosting
```

Só roda com aval do dono. `--only hosting` não toca regras do Firestore nem do Storage.
