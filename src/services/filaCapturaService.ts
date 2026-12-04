/**
 * Fila da captura pelo celular, em IndexedDB nativo.
 * O service worker grava o que chegou pelo compartilhar; a tela confirma com o comentário;
 * o escoamento manda para a conta e só então apaga. Este módulo não importa Firebase:
 * o service worker carrega ele inteiro.
 */

const BANCO = 'lembretes-captura';
const LOJA = 'capturas';

export interface RegistroCaptura {
  id: string;
  recebidoEm: string;
  titulo: string | null;
  texto: string | null;
  url: string | null;
  imagens: Blob[];
  comentario: string | null;
  /** Tags escolhidas por toque; registro gravado antes desta versão não tem o campo. */
  tags?: string[];
  confirmadoEm: string | null;
}

export type NovaCaptura = Pick<RegistroCaptura, 'titulo' | 'texto' | 'url' | 'imagens'>;

function abrir(): Promise<IDBDatabase> {
  return new Promise((resolver, rejeitar) => {
    const pedido = indexedDB.open(BANCO, 1);
    pedido.onupgradeneeded = () => {
      if (!pedido.result.objectStoreNames.contains(LOJA)) pedido.result.createObjectStore(LOJA, { keyPath: 'id' });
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

// Dois compartilhamentos no mesmo milissegundo ainda saem na ordem em que chegaram.
let ultimoRecebimento = 0;

export async function gravarCaptura(nova: NovaCaptura): Promise<RegistroCaptura> {
  ultimoRecebimento = Math.max(Date.now(), ultimoRecebimento + 1);
  const registro: RegistroCaptura = {
    ...nova,
    id: crypto.randomUUID(),
    recebidoEm: new Date(ultimoRecebimento).toISOString(),
    comentario: null,
    tags: [],
    confirmadoEm: null,
  };
  await naLoja('readwrite', (loja) => loja.put(registro));
  return registro;
}

export async function lerCaptura(id: string): Promise<RegistroCaptura | null> {
  return (await naLoja<RegistroCaptura | undefined>('readonly', (loja) => loja.get(id))) ?? null;
}

export async function confirmarCaptura(id: string, comentario: string, tags: string[] = []): Promise<void> {
  const atual = await lerCaptura(id);
  if (!atual) throw new Error('A captura não está mais neste aparelho.');
  await naLoja('readwrite', (loja) => loja.put({ ...atual, comentario, tags, confirmadoEm: new Date().toISOString() }));
}

export async function listarConfirmadas(): Promise<RegistroCaptura[]> {
  const todos = await naLoja<RegistroCaptura[]>('readonly', (loja) => loja.getAll());
  return todos.filter((r) => r.confirmadoEm !== null).sort((a, b) => a.recebidoEm.localeCompare(b.recebidoEm));
}

export async function removerCaptura(id: string): Promise<void> {
  await naLoja('readwrite', (loja) => loja.delete(id));
}

export interface PortaEnvio {
  /** Cria os laços de um registro e devolve os ids na ordem. */
  enviar: (registro: RegistroCaptura) => Promise<string[]>;
  /** Resolve quando o laço está confirmado na conta; rejeita na falha. */
  aguardar: (lacoId: string) => Promise<void>;
}

/**
 * Escoa um registro confirmado por vez, do mais antigo para o mais novo.
 * Só apaga depois de todos os laços do registro confirmados na conta; na falha, para e
 * mantém o registro para a próxima tentativa. Devolve quantos registros saíram.
 */
export async function escoarFila(porta: PortaEnvio): Promise<number> {
  let enviados = 0;
  for (;;) {
    const [proximo] = await listarConfirmadas();
    if (!proximo) return enviados;
    try {
      const ids = await porta.enviar(proximo);
      await Promise.all(ids.map((id) => porta.aguardar(id)));
    } catch (erro) {
      console.warn('A captura ficou na fila para a próxima tentativa', erro);
      return enviados;
    }
    await removerCaptura(proximo.id);
    enviados++;
  }
}
