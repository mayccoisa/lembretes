import { collection, deleteDoc, doc, getDoc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { deleteObject, ref, uploadBytes } from 'firebase/storage';
import {
  calcularCota,
  COLECAO_ASSINATURAS,
  COLECAO_USO_VOZ,
  mesReferencia,
  planoDe,
  type CotaVoz,
} from '../contracts/planoVoz';
import {
  COLECAO_TRANSCRICOES,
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

/**
 * Plano e uso de voz da conta no mês corrente (UTC). Só leitura: quem escreve é o transcritor e o
 * script de plano. Sem documento de plano a conta é gratuita; sem documento de uso, zero.
 */
export async function obterCotaVoz(uid: string, agora: Date = new Date()): Promise<CotaVoz> {
  const { banco } = recursos(uid);
  const [assinatura, uso] = await Promise.all([
    getDoc(doc(banco, COLECAO_ASSINATURAS, uid)),
    getDoc(doc(banco, COLECAO_USO_VOZ, uid)),
  ]);
  const meses: unknown = uso.exists() ? uso.data().meses : null;
  const usadas = meses && typeof meses === 'object' ? (meses as Record<string, unknown>)[mesReferencia(agora)] : 0;
  return calcularCota(planoDe(assinatura.exists() ? assinatura.data().plano : null), typeof usadas === 'number' ? usadas : 0);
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
