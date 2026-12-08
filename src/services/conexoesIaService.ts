import { collection, deleteDoc, doc, onSnapshot } from 'firebase/firestore';
import { conexaoDeDocumento, ordenarConexoes, type ConexaoIa } from '../contracts/conexoesIa';
import { recursos } from './sincronizacaoService';

/**
 * Conexões de IA da conta no Firestore (usuarios/{uid}/conexoes_ia). Carrega sob demanda:
 * o cartão da lateral só pede este módulo depois do primeiro paint.
 * As regras deixam o dono ler e apagar; ninguém grava pelo cliente.
 */
function colecao(uid: string) {
  return collection(recursos(uid).banco, 'usuarios', uid, 'conexoes_ia');
}

/** Observa as conexões não revogadas, mais recente primeiro. Devolve a função que para. */
export function observarConexoesIa(
  uid: string,
  aoMudar: (conexoes: ConexaoIa[]) => void,
  aoFalhar: (erro: unknown) => void,
): () => void {
  return onSnapshot(
    colecao(uid),
    (snap) => {
      const lista = snap.docs
        .map((d) => conexaoDeDocumento(d.id, d.data()))
        .filter((c): c is ConexaoIa => c !== null);
      aoMudar(ordenarConexoes(lista));
    },
    aoFalhar,
  );
}

/** Apaga o documento da conexão: a próxima chamada daquela IA recebe 401 e pede login de novo. */
export function desconectarIa(uid: string, conexaoId: string): Promise<void> {
  return deleteDoc(doc(colecao(uid), conexaoId));
}
