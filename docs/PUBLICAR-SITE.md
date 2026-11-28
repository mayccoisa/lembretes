# Publicar o site lembretes.maykcoisa.com.br

Fatia 2 do `PLANO-CONTA-WEB-TRANSCRICAO.md`. O site é HTML e CSS estáticos em `site/`, gerados em `site/dist` por `npm run site:build`, e servidos pelo Firebase Hosting do mesmo projeto do app. **Deploy só com aval explícito do dono.**

## O que existe no repositório

| Peça | Caminho |
| --- | --- |
| Página e estilo | `site/index.html`, `site/estilo.css` |
| Build (lê `CHANGELOG.md` e injeta Novidades e versão) | `scripts/build-site.mjs` |
| Servidor local de conferência (porta 4180) | `scripts/dev-site.mjs` |
| Configuração do Hosting | chave `hosting` em `firebase.json` (pasta `site/dist`, `cleanUrls`, cache de 7 dias para assets e 5 minutos para HTML) |

```bash
npm run site:build   # gera site/dist
npm run site:dev     # gera e serve em http://localhost:4180
```

O botão **Baixar para Windows** aponta para `https://github.com/mayccoisa/lembretes/releases/latest/download/lembretes.exe`. Funciona enquanto toda release publicar o asset com o nome `lembretes.exe` (é assim da v0.2.0 à v0.5.0). Se o nome mudar, o link quebra: ajustar em `site/index.html`.

Novidades mostra as 3 versões mais recentes do `CHANGELOG.md`. Toda release nova pede um `npm run site:build` e um deploy do Hosting para a página acompanhar.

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

## Rewrite reservado para o mural web (fatia 3, não ativo)

Quando o mural web existir, ele entra em `/app`. Nesse dia, duas mudanças:

1. Em `firebase.json`, dentro de `hosting`, acrescentar:

   ```json
   "rewrites": [
     { "source": "/app/**", "destination": "/app/index.html" }
   ]
   ```

   e garantir que o build do mural grave em `site/dist/app/`.
2. Em `scripts/build-site.mjs`, trocar `ABRIR_NO_NAVEGADOR` para `true`: o botão **Abrir no navegador** aparece ao lado do download, apontando para `/app`.

## Comando de deploy

```bash
npm run site:build
firebase deploy --only hosting
```

Só roda com aval do dono. `--only hosting` não toca regras do Firestore nem do Storage.
