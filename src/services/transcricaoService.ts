import { collection, deleteDoc, doc, getDoc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { deleteObject, ref, uploadBytes } from 'firebase/storage';
import {
  COLECAO_TRANSCRICOES,
  DOCUMENTO_CONFIG_TRANSCRICAO,
  type EntradaFila,
  type ExtensaoAudio,
  type StatusFila,
} from '../contracts/transcricao';
import { recursos } from './sincronizacaoService';

/**
 * Cliente da fila de transcrição (docs/TRANSCRICAO.md, "Ordem do cliente").
 * Sobe o áudio, cria a entrada em na_fila, escuta até pronta ou erro e apaga a entrada
 * depois de usar o texto. O áudio nunca fica guardado: quem apaga é o transcritor.
 */

/** Só quem está na lista de liberados consegue ler config/transcricao. */
export async function contaLiberada(uid: string): Promise<boolean> {
  try {
    const { banco } = recursos(uid);
    const [colecao, id] = DOCUMENTO_CONFIG_TRANSCRICAO.split('/');
    await getDoc(doc(banco, colecao, id));
    return true;
  } catch {
    return false;
  }
}

export async function enviarAudio(
  uid: string,
  audio: Blob,
  duracaoSegundos: number,
  extensao: ExtensaoAudio,
): Promise<string> {
  const { banco, storage } = recursos(uid);
  const id = doc(collection(banco, COLECAO_TRANSCRICOES)).id;
  const caminhoAudio = `${COLECAO_TRANSCRICOES}/${uid}/${id}.${extensao}`;
  const tipo = audio.type.startsWith('audio/') ? audio.type : `audio/${extensao === 'mp3' ? 'mpeg' : extensao}`;
  const arquivo = ref(storage, caminhoAudio);
  await uploadBytes(arquivo, audio, { contentType: tipo });
  try {
    await setDoc(doc(banco, COLECAO_TRANSCRICOES, id), {
      uid,
      status: 'na_fila',
      caminhoAudio,
      duracaoDeclarada: Math.min(120, Math.max(0.1, Math.round(duracaoSegundos * 10) / 10)),
      criadoEm: serverTimestamp(),
      atualizadoEm: serverTimestamp(),
    });
  } catch (erro) {
    await deleteObject(arquivo).catch(() => undefined);
    throw erro;
  }
  return id;
}

export function observarEntrada(
  uid: string,
  id: string,
  aoMudar: (entrada: EntradaFila | null) => void,
  aoFalhar: (erro: unknown) => void,
): () => void {
  const { banco } = recursos(uid);
  return onSnapshot(
    doc(banco, COLECAO_TRANSCRICOES, id),
    (foto) => {
      if (!foto.exists()) return aoMudar(null);
      const dados = foto.data();
      aoMudar({
        status: dados.status as StatusFila,
        texto: typeof dados.texto === 'string' ? dados.texto : null,
        erro: typeof dados.erro === 'string' ? dados.erro : null,
      });
    },
    aoFalhar,
  );
}

export async function apagarEntrada(uid: string, id: string): Promise<void> {
  const { banco } = recursos(uid);
  await deleteDoc(doc(banco, COLECAO_TRANSCRICOES, id));
}

// Pendência local: o id da fila sobrevive a recarregar a página ou reabrir o app.
function chavePendencia(uid: string): string {
  return `lembretes:transcricao-pendente:${uid}`;
}

export function lerPendencia(uid: string): string | null {
  try {
    return localStorage.getItem(chavePendencia(uid));
  } catch {
    return null;
  }
}

export function guardarPendencia(uid: string, id: string | null): void {
  try {
    if (id) localStorage.setItem(chavePendencia(uid), id);
    else localStorage.removeItem(chavePendencia(uid));
  } catch {
    // Sem armazenamento local a transcrição segue; só não sobrevive a recarregar.
  }
}
