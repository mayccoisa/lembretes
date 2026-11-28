// Regras da fila de transcrição no emulador (docs/TRANSCRICAO.md).
// Rodar com os emuladores de transcritor/firebase.teste.json:
//   cd transcritor; npm run regras
import assert from 'node:assert/strict';

const projeto = 'demo-lembretes';
const hostAuth = process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '127.0.0.1:19099';
const hostBanco = process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:18080';
const hostStorage = process.env.FIREBASE_STORAGE_EMULATOR_HOST ?? '127.0.0.1:19199';
const auth = `http://${hostAuth}/identitytoolkit.googleapis.com/v1`;
const raiz = `projects/${projeto}/databases/(default)/documents`;
const banco = `http://${hostBanco}/v1/${raiz}`;
const storage = `http://${hostStorage}/v0/b/${projeto}.appspot.com/o`;
const dono = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
const sufixo = Date.now().toString(36);

async function json(resposta, contexto) {
  const corpo = await resposta.text();
  assert.ok(resposta.ok, `${contexto}: ${resposta.status} ${corpo}`);
  return JSON.parse(corpo);
}

export async function novaConta(nome, { verificada = true } = {}) {
  const email = `${nome}-${sufixo}@example.test`;
  const senha = 'senha-de-teste';
  const criada = await json(await fetch(`${auth}/accounts:signUp?key=demo`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: senha, returnSecureToken: true }),
  }), `criar ${nome}`);
  if (verificada) {
    await json(await fetch(`${auth}/projects/${projeto}/accounts:update`, {
      method: 'POST', headers: dono, body: JSON.stringify({ localId: criada.localId, emailVerified: true }),
    }), `verificar ${nome}`);
  }
  const entrada = await json(await fetch(`${auth}/accounts:signInWithPassword?key=demo`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: senha, returnSecureToken: true }),
  }), `entrar ${nome}`);
  return { email, uid: entrada.localId, idToken: entrada.idToken };
}

export async function definirLiberados(emails) {
  await json(await fetch(`${banco}/config/transcricao`, {
    method: 'PATCH', headers: dono,
    body: JSON.stringify({ fields: { liberados: { arrayValue: { values: emails.map((e) => ({ stringValue: e })) } } } }),
  }), 'gravar config/transcricao');
}

/** Cria a entrada como o cliente da fatia 5 vai criar: criadoEm e atualizadoEm pelo relógio do servidor. */
export function criarEntrada(conta, id, campos = {}) {
  const fields = {
    uid: { stringValue: conta.uid },
    status: { stringValue: 'na_fila' },
    caminhoAudio: { stringValue: `transcricoes/${conta.uid}/${id}.webm` },
    duracaoDeclarada: { doubleValue: 6 },
    ...campos,
  };
  return fetch(`http://${hostBanco}/v1/${raiz}:commit`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${conta.idToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      writes: [{
        update: { name: `${raiz}/transcricoes/${id}`, fields },
        updateTransforms: [
          { fieldPath: 'criadoEm', setToServerValue: 'REQUEST_TIME' },
          { fieldPath: 'atualizadoEm', setToServerValue: 'REQUEST_TIME' },
        ],
        currentDocument: { exists: false },
      }],
    }),
  });
}

export function subirAudio(conta, caminho, bytes, contentType = 'audio/webm') {
  const limite = 'transcricao-lembretes';
  const meta = JSON.stringify({ name: caminho, contentType });
  const inicio = `--${limite}\r\nContent-Type: application/json; charset=utf-8\r\n\r\n${meta}\r\n--${limite}\r\nContent-Type: ${contentType}\r\n\r\n`;
  return fetch(`${storage}?name=${encodeURIComponent(caminho)}`, {
    method: 'POST',
    headers: {
      ...(conta ? { Authorization: `Firebase ${conta.idToken}` } : {}),
      'X-Goog-Upload-Protocol': 'multipart',
      'Content-Type': `multipart/related; boundary=${limite}`,
    },
    body: Buffer.concat([Buffer.from(inicio), bytes, Buffer.from(`\r\n--${limite}--`)]),
  });
}

const acessar = (conta, metodo, caminho, corpo) => fetch(`${banco}/${caminho}`, {
  method: metodo,
  headers: { ...(conta ? { Authorization: `Bearer ${conta.idToken}` } : {}), 'Content-Type': 'application/json' },
  body: corpo && JSON.stringify(corpo),
});

const consultarPorUid = (conta, uid) => fetch(`http://${hostBanco}/v1/${raiz}:runQuery`, {
  method: 'POST',
  headers: { Authorization: `Bearer ${conta.idToken}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ structuredQuery: {
    from: [{ collectionId: 'transcricoes' }],
    where: { fieldFilter: { field: { fieldPath: 'uid' }, op: 'EQUAL', value: { stringValue: uid } } },
  } }),
});

async function status(resposta, esperado, contexto) {
  assert.equal(resposta.status, esperado, `${contexto}: ${await resposta.text()}`);
  casos += 1;
}

let casos = 0;

async function verificar() {
  const [liberada, outra, fora, semVerificar] = await Promise.all([
    novaConta('liberada'), novaConta('outra'), novaConta('fora'), novaConta('sem-verificar', { verificada: false }),
  ]);
  await definirLiberados([liberada.email, outra.email, semVerificar.email]);

  // Firestore
  await status(await acessar(liberada, 'GET', 'config/transcricao'), 200, 'liberada lê a sonda');
  await status(await acessar(fora, 'GET', 'config/transcricao'), 403, 'não liberada não lê a lista');
  await status(await acessar(liberada, 'PATCH', 'config/transcricao', { fields: {} }), 403, 'cliente não escreve a lista');
  await status(await criarEntrada(liberada, 'ok1'), 200, 'liberada cria a própria entrada em na_fila');
  await status(await criarEntrada(fora, 'f1'), 403, 'não liberada não cria');
  await status(await criarEntrada(semVerificar, 's1'), 403, 'e-mail na lista sem verificação não cria');
  await status(await criarEntrada(liberada, 'u1', { uid: { stringValue: outra.uid } }), 403, 'entrada em nome de outra conta');
  await status(await criarEntrada(liberada, 'p1', { status: { stringValue: 'pronta' } }), 403, 'cliente não cria já pronta');
  await status(await criarEntrada(liberada, 't1', { texto: { stringValue: 'forjado' } }), 403, 'cliente não escreve texto');
  await status(await criarEntrada(liberada, 'd1', { duracaoDeclarada: { doubleValue: 121 } }), 403, 'duração acima de 2 minutos');
  await status(await criarEntrada(liberada, 'c1', { caminhoAudio: { stringValue: `transcricoes/${outra.uid}/c1.webm` } }), 403, 'caminho de áudio alheio');
  await status(await acessar(liberada, 'GET', 'transcricoes/ok1'), 200, 'liberada lê a própria');
  await status(await acessar(outra, 'GET', 'transcricoes/ok1'), 403, 'outra conta não lê');
  await status(await consultarPorUid(liberada, liberada.uid), 200, 'liberada lista as próprias');
  await status(await consultarPorUid(outra, liberada.uid), 403, 'outra conta não lista as alheias');
  await status(await acessar(liberada, 'PATCH', 'transcricoes/ok1?updateMask.fieldPaths=status', { fields: { status: { stringValue: 'pronta' } } }), 403, 'cliente não muda status');
  await status(await acessar(liberada, 'PATCH', 'transcricoes/ok1?updateMask.fieldPaths=texto', { fields: { texto: { stringValue: 'x' } } }), 403, 'cliente não muda texto');
  await status(await acessar(outra, 'DELETE', 'transcricoes/ok1'), 403, 'outra conta não apaga');
  await status(await acessar(liberada, 'DELETE', 'transcricoes/ok1'), 200, 'liberada apaga a própria');
  console.log('Firestore: fila aceita só a entrada própria em na_fila de conta liberada.');

  // Storage
  const audio = Buffer.alloc(2048, 1);
  const proprio = `transcricoes/${liberada.uid}/a1.webm`;
  const url = `${storage}/${encodeURIComponent(proprio)}`;
  await status(await subirAudio(fora, `transcricoes/${fora.uid}/a1.webm`, audio), 403, 'não liberada não sobe');
  await status(await subirAudio(semVerificar, `transcricoes/${semVerificar.uid}/a1.webm`, audio), 403, 'sem verificação não sobe');
  await status(await subirAudio(outra, proprio, audio), 403, 'outra conta não sobe no caminho alheio');
  await status(await subirAudio(liberada, `transcricoes/${liberada.uid}/grande.webm`, Buffer.alloc(3 * 1024 * 1024 + 1, 1)), 403, 'acima de 3 MB');
  await status(await subirAudio(liberada, `transcricoes/${liberada.uid}/texto.webm`, audio, 'text/plain'), 403, 'tipo fora de audio/*');
  await status(await subirAudio(liberada, `transcricoes/${liberada.uid}/a1.exe`, audio), 403, 'extensão fora da lista');
  await status(await subirAudio(liberada, proprio, audio, 'audio/webm;codecs=opus'), 200, 'liberada sobe no próprio caminho');
  await status(await fetch(`${url}?alt=media`, { headers: { Authorization: `Firebase ${outra.idToken}` } }), 403, 'outra conta não baixa');
  await status(await fetch(url, { method: 'DELETE', headers: { Authorization: `Firebase ${outra.idToken}` } }), 403, 'outra conta não apaga');
  await status(await fetch(url, { method: 'DELETE', headers: { Authorization: `Firebase ${liberada.idToken}` } }), 204, 'liberada apaga o próprio');
  console.log('Storage: áudio só de conta liberada, no próprio caminho, audio/* até 3 MB.');
  console.log(`${casos} casos de regra passaram.`);
}

if (import.meta.url === `file:///${process.argv[1].replaceAll('\\', '/')}`) await verificar();
