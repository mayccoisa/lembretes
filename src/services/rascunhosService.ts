import type { Rascunho } from '../contracts/rascunho';

/**
 * Rascunhos de lembrete em IndexedDB nativo, no mesmo molde da fila de captura
 * (filaCapturaService.ts): um banco próprio, uma loja com índice por dono (uid da conta, ou a
 * chave local sem conta). Só neste aparelho: nada sincroniza entre aparelhos nesta fatia.
 */

const BANCO = 'lembretes-rascunhos';
const LOJA = 'rascunhos';
const INDICE_DONO = 'dono';

function abrir(): Promise<IDBDatabase> {
  return new Promise((resolver, rejeitar) => {
    const pedido = indexedDB.open(BANCO, 1);
    pedido.onupgradeneeded = () => {
      if (!pedido.result.objectStoreNames.contains(LOJA)) {
        pedido.result.createObjectStore(LOJA, { keyPath: 'id' }).createIndex(INDICE_DONO, 'dono');
      }
    };
    pedido.onsuccess = () => resolver(pedido.result);
    pedido.onerror = () => rejeitar(pedido.error);
  });
}

async function naLoja<T>(modo: IDBTransactionMode, operar: (loja: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const banco = await abrir();
  try {
    return await new Promise<T>((resolver, rejeitar) => {
      const transacao = banco.transaction(LOJA, modo);
      const pedido = operar(transacao.objectStore(LOJA));
      transacao.oncomplete = () => resolver(pedido.result);
      transacao.onerror = () => rejeitar(transacao.error);
      transacao.onabort = () => rejeitar(transacao.error);
    });
  } finally {
    banco.close();
  }
}

export async function listarRascunhos(dono: string): Promise<Rascunho[]> {
  return naLoja<Rascunho[]>('readonly', (loja) => loja.index(INDICE_DONO).getAll(dono));
}

export async function lerRascunho(id: string): Promise<Rascunho | null> {
  return (await naLoja<Rascunho | undefined>('readonly', (loja) => loja.get(id))) ?? null;
}

/** Grava de vez (a transação só resolve depois de completa): quem chama pode limpar a tela. */
export async function gravarRascunho(rascunho: Rascunho): Promise<void> {
  await naLoja('readwrite', (loja) => loja.put(rascunho));
}

export async function apagarRascunho(id: string): Promise<void> {
  await naLoja('readwrite', (loja) => loja.delete(id));
}
