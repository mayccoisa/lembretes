// Adaptadores do firebase-admin para o repositório e o armazenamento que a fila espera.
// A credencial é a padrão do Google: GOOGLE_APPLICATION_CREDENTIALS (caminho fora do git) quando existe,
// senão a do gcloud auth application-default login. Com
// FIRESTORE_EMULATOR_HOST e FIREBASE_STORAGE_EMULATOR_HOST o admin fala com o emulador sem credencial.
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getFirestore, FieldValue, Timestamp } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { COLECAO, COLECAO_ASSINATURAS, COLECAO_USO_VOZ, STATUS, planoDe } from './contrato.mjs';

export function conectar({ projectId, bucket }) {
  const noEmulador = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
  const app = initializeApp({
    projectId,
    storageBucket: bucket,
    ...(noEmulador ? {} : { credential: applicationDefault() }),
  });
  return { db: getFirestore(app), balde: getStorage(app).bucket() };
}

function paraDatas(dados) {
  const saida = { ...dados };
  for (const [chave, valor] of Object.entries(saida)) if (valor instanceof Timestamp) saida[chave] = valor.toDate();
  return saida;
}

export function criarRepositorio(db) {
  const colecao = db.collection(COLECAO);
  return {
    async reivindicar(id) {
      return db.runTransaction(async (tx) => {
        const ref = colecao.doc(id);
        const atual = await tx.get(ref);
        if (!atual.exists || atual.get('status') !== STATUS.NA_FILA) return null;
        const tentativas = (atual.get('tentativas') ?? 0) + 1;
        tx.update(ref, { status: STATUS.TRANSCREVENDO, tentativas, atualizadoEm: new Date() });
        return { ...paraDatas(atual.data()), tentativas };
      });
    },
    async atualizar(id, campos) {
      await colecao.doc(id).update(campos);
    },
    async cotaDoMes(uid, mes) {
      const [assinatura, uso] = await Promise.all([
        db.collection(COLECAO_ASSINATURAS).doc(uid).get(),
        db.collection(COLECAO_USO_VOZ).doc(uid).get(),
      ]);
      const usadas = uso.exists ? uso.get('meses')?.[mes] : 0;
      return { plano: planoDe(assinatura.exists ? assinatura.get('plano') : null), usadas: Number(usadas) || 0 };
    },
    /** Pronta e a cota gasta no mesmo lote: uma não acontece sem a outra. */
    async concluir(id, campos, { uid, mes }) {
      const lote = db.batch();
      lote.update(colecao.doc(id), campos);
      lote.set(db.collection(COLECAO_USO_VOZ).doc(uid), { meses: { [mes]: FieldValue.increment(1) } }, { merge: true });
      await lote.commit();
    },
    async listarPorStatus(status) {
      const consulta = await colecao.where('status', '==', status).get();
      return consulta.docs.map((d) => ({ id: d.id, dados: paraDatas(d.data()) }));
    },
    async apagar(id) {
      await colecao.doc(id).delete();
    },
    /** Escuta a fila. Sem orderBy para não exigir índice composto; a ordem sai por criadoEm aqui. */
    escutarFila(aoMudar, aoFalhar) {
      return colecao.where('status', '==', STATUS.NA_FILA).onSnapshot((consulta) => {
        const itens = consulta.docs
          .map((d) => ({ id: d.id, criadoEm: d.get('criadoEm')?.toMillis?.() ?? 0 }))
          .sort((a, b) => a.criadoEm - b.criadoEm);
        aoMudar(itens.map((i) => i.id));
      }, aoFalhar);
    },
  };
}

export function criarArmazenamento(balde) {
  return {
    async baixar(caminho, destino) {
      await balde.file(caminho).download({ destination: destino });
    },
    async apagar(caminho) {
      await balde.file(caminho).delete({ ignoreNotFound: true });
    },
  };
}
