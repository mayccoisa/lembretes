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

/** Mês corrente em UTC, 'AAAA-MM': o mesmo que as regras calculam de request.time. */
export function mesAtual() {
  return new Date().toISOString().slice(0, 7);
}

/** Grava assinaturas/{uid} como o script definir-plano (admin). */
export async function definirPlano(uid, plano) {
  await json(await fetch(`${banco}/assinaturas/${uid}`, {
    method: 'PATCH', headers: dono,
    body: JSON.stringify({ fields: { plano: { stringValue: plano }, atualizadoEm: { timestampValue: new Date().toISOString() } } }),
  }), `gravar assinaturas/${uid}`);
}

/** Grava usoVoz/{uid} com n transcritas no mês informado (admin). */
export async function definirUso(uid, usadas, mes = mesAtual()) {
  await json(await fetch(`${banco}/usoVoz/${uid}`, {
    method: 'PATCH', headers: dono,
    body: JSON.stringify({ fields: { meses: { mapValue: { fields: { [mes]: { integerValue: String(usadas) } } } } } }),
  }), `gravar usoVoz/${uid}`);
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
  const [nova, nove, dez, ilimitada, outra, semVerificar] = await Promise.all([
    novaConta('nova'), novaConta('nove'), novaConta('dez'), novaConta('ilimitada'), novaConta('outra'),
    novaConta('sem-verificar', { verificada: false }),
  ]);
  const mes = mesAtual();
  await Promise.all([
    definirUso(nove.uid, 9),
    definirUso(dez.uid, 10),
    definirPlano(ilimitada.uid, 'ilimitado'),
    definirUso(ilimitada.uid, 50),
    // Mês passado cheio não pesa no mês corrente.
    definirUso(outra.uid, 10, '2000-01'),
  ]);

  // Firestore: plano e uso
  await status(await acessar(nove, 'GET', `usoVoz/${nove.uid}`), 200, 'conta lê o próprio uso');
  await status(await acessar(ilimitada, 'GET', `assinaturas/${ilimitada.uid}`), 200, 'conta lê a própria assinatura');
  await status(await acessar(nova, 'GET', `assinaturas/${nova.uid}`), 404, 'sem assinatura: o get passa e o documento não existe');
  await status(await acessar(nove, 'GET', `usoVoz/${dez.uid}`), 403, 'conta não lê o uso alheio');
  await status(await acessar(nove, 'GET', `assinaturas/${ilimitada.uid}`), 403, 'conta não lê a assinatura alheia');
  await status(await acessar(nove, 'GET', 'usoVoz'), 403, 'cliente não lista usoVoz');
  await status(await acessar(nove, 'GET', 'assinaturas'), 403, 'cliente não lista assinaturas');
  await status(await acessar(dez, 'PATCH', `usoVoz/${dez.uid}`, { fields: { meses: { mapValue: { fields: { [mes]: { integerValue: '0' } } } } } }), 403, 'cliente não zera o próprio uso');
  await status(await acessar(nova, 'PATCH', `usoVoz/${nova.uid}`, { fields: {} }), 403, 'cliente não cria o próprio uso');
  await status(await acessar(nova, 'PATCH', `assinaturas/${nova.uid}`, { fields: { plano: { stringValue: 'ilimitado' } } }), 403, 'cliente não se dá o ilimitado');
  await status(await acessar(ilimitada, 'DELETE', `assinaturas/${ilimitada.uid}`), 403, 'cliente não apaga a assinatura');
  await status(await acessar(dez, 'DELETE', `usoVoz/${dez.uid}`), 403, 'cliente não apaga o uso');
  await status(await acessar(nova, 'GET', 'config/transcricao'), 403, 'config/transcricao saiu das regras');

  // Firestore: criação limitada pelo plano
  await status(await criarEntrada(nova, `n1-${sufixo}`), 200, 'sem plano nem uso (gratuito, zero) cria');
  await status(await criarEntrada(semVerificar, `s1-${sufixo}`), 200, 'e-mail não verificado também cria');
  await status(await criarEntrada(nove, `g9-${sufixo}`), 200, 'gratuito com 9 no mês cria');
  await status(await criarEntrada(dez, `g10-${sufixo}`), 403, 'gratuito com 10 no mês é recusado');
  await status(await criarEntrada(ilimitada, `i50-${sufixo}`), 200, 'ilimitado com 50 no mês cria');
  await status(await criarEntrada(outra, `mp-${sufixo}`), 200, 'mês passado cheio não bloqueia');

  // Firestore: forma da entrada
  const ok = `ok1-${sufixo}`;
  await status(await criarEntrada(nova, ok), 200, 'cria a própria entrada em na_fila');
  await status(await criarEntrada(nova, 'u1', { uid: { stringValue: outra.uid } }), 403, 'entrada em nome de outra conta');
  await status(await criarEntrada(nova, 'p1', { status: { stringValue: 'pronta' } }), 403, 'cliente não cria já pronta');
  await status(await criarEntrada(nova, 't1', { texto: { stringValue: 'forjado' } }), 403, 'cliente não escreve texto');
  await status(await criarEntrada(nova, 'd1', { duracaoDeclarada: { doubleValue: 121 } }), 403, 'duração acima de 2 minutos');
  await status(await criarEntrada(nova, 'c1', { caminhoAudio: { stringValue: `transcricoes/${outra.uid}/c1.webm` } }), 403, 'caminho de áudio alheio');
  await status(await acessar(nova, 'GET', `transcricoes/${ok}`), 200, 'lê a própria');
  await status(await acessar(outra, 'GET', `transcricoes/${ok}`), 403, 'outra conta não lê');
  await status(await consultarPorUid(nova, nova.uid), 200, 'lista as próprias');
  await status(await consultarPorUid(outra, nova.uid), 403, 'outra conta não lista as alheias');
  await status(await acessar(nova, 'PATCH', `transcricoes/${ok}?updateMask.fieldPaths=status`, { fields: { status: { stringValue: 'pronta' } } }), 403, 'cliente não muda status');
  await status(await acessar(nova, 'PATCH', `transcricoes/${ok}?updateMask.fieldPaths=texto`, { fields: { texto: { stringValue: 'x' } } }), 403, 'cliente não muda texto');
  await status(await acessar(outra, 'DELETE', `transcricoes/${ok}`), 403, 'outra conta não apaga');
  await status(await acessar(nova, 'DELETE', `transcricoes/${ok}`), 200, 'apaga a própria');
  console.log('Firestore: qualquer conta logada cria dentro do plano; plano e uso só o admin escreve.');

  // Storage
  const audio = Buffer.alloc(2048, 1);
  const proprio = `transcricoes/${nova.uid}/a1.webm`;
  const url = `${storage}/${encodeURIComponent(proprio)}`;
  await status(await subirAudio(null, `transcricoes/${nova.uid}/anon.webm`, audio), 403, 'sem login não sobe');
  await status(await subirAudio(semVerificar, `transcricoes/${semVerificar.uid}/a1.webm`, audio), 200, 'conta logada sem verificação sobe no próprio caminho');
  await status(await subirAudio(outra, proprio, audio), 403, 'outra conta não sobe no caminho alheio');
  await status(await subirAudio(nova, `transcricoes/${nova.uid}/grande.webm`, Buffer.alloc(3 * 1024 * 1024 + 1, 1)), 403, 'acima de 3 MB');
  await status(await subirAudio(nova, `transcricoes/${nova.uid}/texto.webm`, audio, 'text/plain'), 403, 'tipo fora de audio/*');
  await status(await subirAudio(nova, `transcricoes/${nova.uid}/a1.exe`, audio), 403, 'extensão fora da lista');
  await status(await subirAudio(nova, proprio, audio, 'audio/webm;codecs=opus'), 200, 'sobe no próprio caminho');
  await status(await fetch(`${url}?alt=media`, { headers: { Authorization: `Firebase ${outra.idToken}` } }), 403, 'outra conta não baixa');
  await status(await fetch(url, { method: 'DELETE', headers: { Authorization: `Firebase ${outra.idToken}` } }), 403, 'outra conta não apaga');
  await status(await fetch(url, { method: 'DELETE', headers: { Authorization: `Firebase ${nova.idToken}` } }), 204, 'apaga o próprio');
  console.log('Storage: áudio de qualquer conta logada, no próprio caminho, audio/* até 3 MB.');
  console.log(`${casos} casos de regra passaram.`);
}

if (import.meta.url === `file:///${process.argv[1].replaceAll('\\', '/')}`) await verificar();
