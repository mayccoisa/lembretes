// @vitest-environment node
/**
 * Regras do Firestore para as coleções internas do MCP na nuvem (plano, seção 4) e o escopo por
 * conta, no emulador, com o SDK web logado por token simulado. Só roda com o emulador de pé.
 */
import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app';
import { connectFirestoreEmulator, deleteDoc, doc, getDoc, getFirestore, setDoc, terminate, type Firestore } from 'firebase/firestore';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const EMULADOR = process.env.FIRESTORE_EMULATOR_HOST;
const INTERNAS = ['mcp_clientes', 'mcp_pedidos', 'mcp_codigos', 'mcp_tokens', 'mcp_limites'];

function clienteDe(uid: string): { app: FirebaseApp; db: Firestore } {
  const app = initializeApp({ projectId: 'demo-lembretes', apiKey: 'chave-do-emulador' }, `regras-${uid}-${Date.now()}`);
  const db = getFirestore(app);
  const [host, porta] = EMULADOR!.split(':');
  connectFirestoreEmulator(db, host, Number(porta), { mockUserToken: { sub: uid, user_id: uid } });
  return { app, db };
}

async function negado(promessa: Promise<unknown>): Promise<void> {
  await expect(promessa).rejects.toMatchObject({ code: 'permission-denied' });
}

describe.skipIf(!EMULADOR)('regras do Firestore no emulador', () => {
  let a: { app: FirebaseApp; db: Firestore };

  beforeAll(() => {
    a = clienteDe('conta-a');
  });

  afterAll(async () => {
    await terminate(a.db);
    await deleteApp(a.app);
  });

  it.each(INTERNAS)('%s: o dono da conta não lê nem grava, nem o documento com o próprio uid', async (colecao) => {
    await negado(getDoc(doc(a.db, colecao, 'conta-a')));
    await negado(setDoc(doc(a.db, colecao, 'conta-a'), { escritasMinuto: 0 }));
  });

  it('a conta A não lê os laços da conta B e lê e grava os próprios', async () => {
    await negado(getDoc(doc(a.db, 'usuarios', 'conta-b', 'lembretes', '00000000-0000-4000-8000-000000000001')));
    await negado(getDoc(doc(a.db, 'usuarios', 'conta-b', 'lembretes_pasta', 'qualquer')));
    await negado(setDoc(doc(a.db, 'usuarios', 'conta-b', 'pastas', 'p-invasora'), { nome: 'x', ordem: null, createdAt: 'a', updatedAt: 'a', deletedAt: null }));
    const proprio = doc(a.db, 'usuarios', 'conta-a', 'pastas', 'p-propria');
    await setDoc(proprio, { nome: 'Minha', ordem: null, createdAt: '2026-12-07T10:00:00.000Z', updatedAt: '2026-12-07T10:00:00.000Z', deletedAt: null });
    const lido = await getDoc(proprio);
    expect(lido.exists()).toBe(true);
    expect(lido.data()?.nome).toBe('Minha');
  });

  it('sem login não lê nada da conta nem das coleções internas', async () => {
    const app = initializeApp({ projectId: 'demo-lembretes', apiKey: 'chave-do-emulador' }, `regras-anonimo-${Date.now()}`);
    const db = getFirestore(app);
    const [host, porta] = EMULADOR!.split(':');
    connectFirestoreEmulator(db, host, Number(porta));
    try {
      await negado(getDoc(doc(db, 'usuarios', 'conta-a', 'lembretes', '00000000-0000-4000-8000-000000000001')));
      await negado(getDoc(doc(db, 'usuarios', 'conta-a', 'pastas', 'p-propria')));
      await negado(getDoc(doc(db, 'mcp_limites', 'conta-a')));
      await negado(setDoc(doc(db, 'mcp_tokens', 'qualquer'), { x: 1 }));
    } finally {
      await terminate(db);
      await deleteApp(app);
    }
  });
});
