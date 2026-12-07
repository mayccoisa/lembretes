// Define o plano de voz de uma conta: grava assinaturas/{uid} { plano, atualizadoEm }.
// Uso: node scripts/definir-plano.mjs <email> <gratuito|ilimitado>
// Produção (lembretes-mayccoisa) usa a credencial padrão do Google: gcloud auth application-default login,
// ou GOOGLE_APPLICATION_CREDENTIALS quando existir. Com FIRESTORE_EMULATOR_HOST e
// FIREBASE_AUTH_EMULATOR_HOST fala com o emulador (projeto demo-lembretes, sem credencial).
// TRANSCRITOR_PROJETO troca o projeto nos dois casos.
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { COLECAO_ASSINATURAS, PLANOS } from '../src/contrato.mjs';

const PROJETO_PRODUCAO = 'lembretes-mayccoisa';

const [email, plano] = process.argv.slice(2);
if (!email || !PLANOS.includes(plano)) {
  console.error(`Uso: node scripts/definir-plano.mjs <email> <${PLANOS.join('|')}>`);
  process.exit(2);
}

const noEmulador = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
if (noEmulador !== Boolean(process.env.FIREBASE_AUTH_EMULATOR_HOST)) {
  console.error('Defina FIRESTORE_EMULATOR_HOST e FIREBASE_AUTH_EMULATOR_HOST juntos, ou nenhum dos dois.');
  process.exit(2);
}
const projectId = process.env.TRANSCRITOR_PROJETO ?? (noEmulador ? 'demo-lembretes' : PROJETO_PRODUCAO);
const app = initializeApp({ projectId, ...(noEmulador ? {} : { credential: applicationDefault() }) });

try {
  const { uid } = await getAuth(app).getUserByEmail(email);
  await getFirestore(app).collection(COLECAO_ASSINATURAS).doc(uid).set({ plano, atualizadoEm: FieldValue.serverTimestamp() });
  console.log(`${email} (${uid}) agora está no plano ${plano} em ${projectId}${noEmulador ? ' (emulador)' : ''}.`);
} catch (erro) {
  const motivo = erro?.code === 'auth/user-not-found' ? `nenhuma conta com o e-mail ${email}` : erro.message;
  console.error(`Não deu para definir o plano em ${projectId}: ${motivo}`);
  process.exitCode = 1;
}
