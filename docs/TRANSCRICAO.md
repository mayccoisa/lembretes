# Lembretes · fila de transcrição

Contrato da fatia 4 (`PLANO-CONTA-WEB-TRANSCRICAO.md`), consumido pela fatia 5 (microfone no compositor). O código espelha este texto em `transcritor/src/contrato.mjs`, e as regras em `firestore.rules` e `storage.rules` repetem os mesmos números: mudou um, mudam os três.

## Como funciona

1. O cliente (app ou web) grava até 2 minutos, sobe o áudio ao Storage e cria a entrada na fila.
2. O transcritor, que roda só no notebook do dono, escuta a fila, transcreve com whisper.cpp na GPU, grava o texto e apaga o áudio.
3. O cliente escuta a própria entrada e, quando ela fica `pronta`, leva o texto ao compositor e apaga a entrada.

Notebook desligado: a entrada espera em `na_fila`. Nenhuma porta aberta, nenhum processamento em nuvem.

## Quem pode

Qualquer conta logada grava, sem exigir e-mail verificado. O limite vem do plano:

| Plano | Gravações por mês |
| --- | --- |
| `gratuito` | 10 |
| `ilimitado` | sem limite |

- Conta sem documento em `assinaturas/{uid}` é `gratuito`.
- Só conta a gravação transcrita (status `pronta`). Erro e recusa não gastam cota.
- O mês é o calendário em UTC, chave `'AAAA-MM'`. A mesma conta vale nas regras (de `request.time`), no app (`mesReferencia` em `src/contracts/planoVoz.ts`) e no transcritor (`transcritor/src/contrato.mjs`).
- A regra de criação de `transcricoes/{id}` deixa passar o `ilimitado` e o `gratuito` com menos de 10 no mês corrente. O transcritor confere de novo ao reivindicar a entrada: gratuito com 10 ou mais vai para `erro` com a frase "Você já usou as 10 gravações gratuitas deste mês. Elas voltam no dia 1." e o áudio é apagado. Como a fila roda uma entrada por vez, duas entradas criadas com 9 no mês resultam numa `pronta` e num `erro`.
- O app mostra o microfone para qualquer conta logada. No gratuito, o contador fica ao lado ("7 de 10 gravações este mês"); esgotada, o botão desabilita e a frase acima aparece. No ilimitado não há contador. A cota relê o uso a cada transcrição terminada.

## Documentos `assinaturas/{uid}` e `usoVoz/{uid}`

| Documento | Campos | Quem escreve |
| --- | --- | --- |
| `assinaturas/{uid}` | `plano` (`'gratuito'` ou `'ilimitado'`), `atualizadoEm` (timestamp) | só o admin, pelo script de plano |
| `usoVoz/{uid}` | `meses`: mapa `{ 'AAAA-MM': n }` com as transcritas de cada mês | só o transcritor, na mesma escrita em lote que grava a `pronta` (`FieldValue.increment(1)`, `set` com `merge`) |

O cliente só lê o próprio documento de cada um (`get`). Não lista e não escreve.

### Script de plano

```powershell
cd C:\proj\lembretes\transcritor; npm run plano -- pessoa@exemplo.com ilimitado
cd C:\proj\lembretes\transcritor; npm run plano -- pessoa@exemplo.com gratuito
```

`scripts/definir-plano.mjs` acha o `uid` pelo e-mail no Auth e grava `assinaturas/{uid}`. Em produção usa o projeto `lembretes-mayccoisa` e a credencial padrão do Google: `GOOGLE_APPLICATION_CREDENTIALS` quando existe, senão a do `gcloud auth application-default login` (sem arquivo de chave). Com `FIRESTORE_EMULATOR_HOST` e `FIREBASE_AUTH_EMULATOR_HOST` fala com o emulador (`demo-lembretes`). `TRANSCRITOR_PROJETO` troca o projeto.

## Documento `transcricoes/{id}`

O `id` é gerado pelo cliente (`doc(collection(db, 'transcricoes')).id`) e é o mesmo do nome do áudio.

| Campo | Tipo | Quem escreve | Quando |
| --- | --- | --- | --- |
| `uid` | string | cliente | na criação, igual a `auth.uid` |
| `status` | `na_fila`, `transcrevendo`, `pronta`, `erro` | cliente cria `na_fila`; o resto é do transcritor | ver transições |
| `caminhoAudio` | string | cliente | `transcricoes/{uid}/{id}.{ext}` |
| `duracaoDeclarada` | number, segundos, `> 0` e `<= 120` | cliente | duração medida pelo gravador |
| `criadoEm` | timestamp | cliente | `serverTimestamp()` |
| `atualizadoEm` | timestamp | cliente na criação (`serverTimestamp()`), depois o transcritor | a cada transição |
| `tentativas` | number | transcritor | soma 1 cada vez que pega a entrada |
| `texto` | string | transcritor | em `pronta` |
| `erro` | string, frase pronta para a interface | transcritor | em `erro` |
| `duracaoReal` | number, segundos | transcritor | medida com ffprobe, em `pronta` |
| `tempoTranscricaoMs` | number | transcritor | só o whisper, em `pronta` |

A criação aceita exatamente os seis campos do cliente; qualquer outro campo (por exemplo `texto`) é recusado. O cliente nunca atualiza a entrada: só cria, lê e apaga a própria.

## Transições

```
na_fila ──transcritor pega──> transcrevendo ──texto──> pronta
   │                              │  └──falha ou acima de 2 min──> erro
   └──entrada inválida──> erro    └──transcritor reiniciou──> na_fila (até 3 tentativas, depois erro)
```

`pronta` e `erro` são finais. Nos dois casos o áudio já foi apagado do Storage.

## Áudio no Storage

`transcricoes/{uid}/{id}.{ext}`, com `ext` em `webm`, `ogg`, `opus`, `mp3`, `m4a` ou `wav`.

- Qualquer conta dona logada sobe no próprio caminho; a cota do plano se confere na criação da entrada.
- `contentType` em `audio/*` (aceita parâmetro, como `audio/webm;codecs=opus`).
- Até 3 MB. Em Opus 32 kbps, 2 minutos dão cerca de 480 KB; WAV sem compressão não cabe em 2 minutos, então o cliente grava em Opus (`MediaRecorder` com `audio/webm;codecs=opus`).
- O dono lê e apaga o próprio áudio; ninguém lista nem sobrescreve.

## Ordem do cliente (fatia 5)

1. Gerar o `id`, subir o áudio em `transcricoes/{uid}/{id}.webm`.
2. Criar `transcricoes/{id}` com `status: 'na_fila'`, `criadoEm` e `atualizadoEm` em `serverTimestamp()`.
3. Se a criação falhar, apagar o áudio.
4. Escutar `transcricoes/{id}` (ou a consulta `where('uid', '==', uid)`): mostrar "na fila" e "transcrevendo"; em `pronta`, levar `texto` ao compositor; em `erro`, mostrar `erro`.
5. Apagar a entrada depois de usar o texto. Se o cliente não apagar, o transcritor apaga `pronta` e `erro` com mais de 24 h.

A recusa acima de 2 minutos acontece em três lugares: o cliente não deixa gravar mais, a regra recusa `duracaoDeclarada > 120` e o transcritor mede a duração real e devolve `erro` com a frase "O áudio tem N s e o limite é de 2 minutos."

## Transcritor (`transcritor/`)

Node com `firebase-admin`, fora do app. Ao subir: devolve à fila o que ficou em `transcrevendo`, limpa o antigo e escuta `status == 'na_fila'`, uma entrada por vez (reivindicada em transação). Converte para WAV 16 kHz mono com ffmpeg e roda `whisper-cli` com CUDA no modelo `ggml-large-v3-turbo-q5_0.bin`, idioma `pt`.

- Pasta de trabalho: `%LOCALAPPDATA%\lembretes-transcritor` (modelo, whisper.cpp, `config.json`, `temp\`, `transcritor.log` rotativo de 1 MB com 4 anteriores, `estado.json` para a bandeja).
- `config.json` guarda só caminhos: `ffmpeg`, `whisperCli`, `modelo`, `projeto`, `bucket` e, opcional, `credencial` (caminho da conta de serviço, fora do git). Sem `credencial`, vale a credencial padrão do Google (`gcloud auth application-default login`). Variáveis de ambiente vencem: `GOOGLE_APPLICATION_CREDENTIALS`, `TRANSCRITOR_FFMPEG`, `TRANSCRITOR_WHISPER`, `TRANSCRITOR_MODELO`, `TRANSCRITOR_PROJETO`, `TRANSCRITOR_BUCKET`.
- Com `FIRESTORE_EMULATOR_HOST` e `FIREBASE_STORAGE_EMULATOR_HOST` roda contra o emulador, sem credencial.
- Ao reivindicar uma entrada lê `assinaturas/{uid}` e `usoVoz/{uid}`; gratuito com 10 ou mais no mês vai para `erro` sem gastar GPU. Ao gravar `pronta`, soma 1 em `usoVoz/{uid}.meses[mes]` no mesmo lote.

### Instalação no notebook

```powershell
cd C:\proj\lembretes\transcritor; powershell -ExecutionPolicy Bypass -File .\instalar.ps1
cd C:\proj\lembretes\transcritor; powershell -ExecutionPolicy Bypass -File .\instalar.ps1 -Credencial 'C:\caminho\fora-do-git\conta-de-servico.json' -RegistrarTarefa
```

A primeira baixa o whisper.cpp (release oficial de `ggml-org/whisper.cpp`, zip CUDA 12.4 para Windows x64) e o modelo (`huggingface.co/ggerganov/whisper.cpp`), grava o `config.json` e instala as dependências. A segunda registra a Tarefa Agendada "Lembretes Transcritor" no logon, que abre `bandeja.ps1` oculto: ícone na bandeja com o estado (aguardando, transcrevendo, erro), Abrir log, Reiniciar e Sair, religando o processo se ele cair. Falta completar `projeto` e `bucket` no `config.json` com os do projeto de produção.

### Verificação

```powershell
cd C:\proj\lembretes\transcritor; npm test
cd C:\proj\lembretes\transcritor; npm run regras
cd C:\proj\lembretes\transcritor; $env:TRANSCRITOR_AUDIO_PROVA='C:\caminho\fala.webm'; npm run prova
```

`npm run regras` e `npm run prova` sobem emuladores próprios (auth 19099, firestore 18080, storage 19199) com as regras da raiz, sem disputar as portas do emulador do app.

Medido na GTX 1050 3 GB em 28/11/2026 (whisper.cpp b5907): 9 s de fala em 2,6 s a 3,9 s; 118 s de áudio em 9,6 s. A primeira execução depois de instalar leva cerca de 29 s, porque o driver compila os kernels CUDA uma vez e guarda em cache.

## Amarrar o laço com a voz ainda na fila

Com o áudio já na fila (`na_fila` ou `transcrevendo`), "Amarrar laço" fica ativo. O laço nasce com o que já houver no compositor; sem nada escrito, nasce com o texto provisório "Texto a caminho", que é trocado pelo texto transcrito quando ele chega. O que a pessoa escreveu nunca é apagado: o texto entra ao fim (no checklist, como item novo).

* **Onde mora o vínculo:** `src/services/textoACaminhoService.ts`, no `localStorage` com a chave `lembretes:texto-a-caminho:v1` (lista de `{ entradaId, lacoId, erro }`). O schema do laço e o SQLite não mudam.
* **Quem aplica:** `OuvinteTextoACaminho` (carregado sob demanda pelo `App.tsx`) escuta na fila cada vínculo sem erro e, na `pronta`, atualiza o laço pelo `useLacos().atualizar`, solta o vínculo e apaga a entrada.
* **Cartão:** mostra "Texto a caminho" enquanto espera; com erro, o motivo, "Tentar de novo" (volta a escutar a entrada) e "Desistir" (esquece o texto; o laço fica como está).
* **Só no aparelho que gravou:** o vínculo não sincroniza. Em outro aparelho o laço aparece sem o texto até este aparelho abrir o app e aplicar.
* **Cota:** conta só o que foi transcrito; cancelar na fila não gasta.
* **Limites conhecidos:** "Tentar de novo" escuta a mesma entrada de novo; se o transcritor marcou erro, ela continua em erro, e o caminho é desistir e gravar outra vez. "Desistir" não apaga a entrada da fila.
