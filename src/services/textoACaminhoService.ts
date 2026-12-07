import type { EntradaFila } from '../contracts/transcricao';
import type { AtualizarLacoInput, Laco } from '../contracts/laco';
import { TEXTO_PROVISORIO } from '../contracts/textoACaminho';

/**
 * Laço amarrado antes de a transcrição terminar: guarda o vínculo entrada da fila → laço, e o
 * texto entra no laço quando a entrada ficar pronta. Vive só neste aparelho (localStorage), sem
 * mexer no schema do laço nem no SQLite; quem gravou em outro aparelho não recebe o texto aqui.
 */
export const CHAVE_TEXTO_A_CAMINHO = 'lembretes:texto-a-caminho:v1';

export { TEXTO_PROVISORIO };

export interface VinculoTexto {
  entradaId: string;
  lacoId: string;
  /** Motivo do erro da transcrição; null enquanto espera. */
  erro: string | null;
}

type Ouvinte = () => void;

const ouvintes = new Set<Ouvinte>();
let cache: VinculoTexto[] | null = null;

function ler(): VinculoTexto[] {
  if (cache) return cache;
  try {
    const bruto = JSON.parse(localStorage.getItem(CHAVE_TEXTO_A_CAMINHO) ?? '[]') as unknown;
    cache = Array.isArray(bruto)
      ? bruto.filter(
          (v): v is VinculoTexto =>
            Boolean(v) && typeof v.entradaId === 'string' && typeof v.lacoId === 'string',
        ).map((v) => ({ entradaId: v.entradaId, lacoId: v.lacoId, erro: typeof v.erro === 'string' ? v.erro : null }))
      : [];
  } catch {
    cache = [];
  }
  return cache;
}

function gravar(lista: VinculoTexto[]): void {
  cache = lista;
  try {
    if (lista.length > 0) localStorage.setItem(CHAVE_TEXTO_A_CAMINHO, JSON.stringify(lista));
    else localStorage.removeItem(CHAVE_TEXTO_A_CAMINHO);
  } catch {
    // Sem armazenamento local o vínculo vale até fechar o app.
  }
  for (const ouvinte of ouvintes) ouvinte();
}

export function listarVinculos(): VinculoTexto[] {
  return ler();
}

export function observarVinculos(ouvinte: Ouvinte): () => void {
  ouvintes.add(ouvinte);
  return () => {
    ouvintes.delete(ouvinte);
  };
}

export function vincular(entradaId: string, lacoId: string): void {
  gravar([...ler().filter((v) => v.entradaId !== entradaId), { entradaId, lacoId, erro: null }]);
}

export function desvincular(entradaId: string): void {
  gravar(ler().filter((v) => v.entradaId !== entradaId));
}

export function marcarErro(entradaId: string, erro: string | null): void {
  gravar(ler().map((v) => (v.entradaId === entradaId ? { ...v, erro } : v)));
}

/** Só para testes: esquece o que foi lido do armazenamento. */
export function reiniciarCacheVinculos(): void {
  cache = null;
}

/** Acrescenta o texto ao fim do que já existe; o provisório é trocado, nunca o que a pessoa escreveu. */
export function juntarTexto(existente: string, novo: string): string {
  const atual = existente.trim() === TEXTO_PROVISORIO ? '' : existente.trimEnd();
  const chegou = novo.trim();
  if (!chegou) return atual;
  return atual ? `${atual}\n\n${chegou}` : chegou;
}

/** O que muda no laço quando o texto chega: texto no fim do texto, ou item novo na lista. */
export function mudancaComTexto(laco: Laco, texto: string, novoId: () => string): AtualizarLacoInput {
  if (laco.modo === 'checklist') {
    const chegou = texto.trim();
    const itens = chegou ? [...laco.itens, { id: novoId(), texto: chegou, concluido: false }] : laco.itens;
    return { id: laco.id, itens, texto: juntarTexto(laco.texto ?? '', '') };
  }
  return { id: laco.id, texto: juntarTexto(laco.texto ?? '', texto) };
}

export interface DependenciasAplicar {
  lerLaco: (id: string) => Laco | undefined;
  atualizar: (input: AtualizarLacoInput) => Promise<unknown>;
  apagarEntrada: (entradaId: string) => Promise<void>;
  novoId: () => string;
}

/**
 * Aplica o estado da entrada ao laço vinculado. Pronta: acrescenta o texto e solta o vínculo.
 * Erro ou entrada sumida: marca o erro e mantém o vínculo, para tentar de novo ou desistir.
 * Laço apagado no meio do caminho: solta o vínculo sem escrever nada.
 */
export async function aplicarEntrada(
  vinculo: VinculoTexto,
  entrada: EntradaFila | null,
  deps: DependenciasAplicar,
): Promise<void> {
  if (!entrada) {
    marcarErro(vinculo.entradaId, 'A transcrição não está mais na fila.');
    return;
  }
  if (entrada.status === 'erro') {
    marcarErro(vinculo.entradaId, entrada.erro ?? 'A transcrição falhou.');
    return;
  }
  if (entrada.status !== 'pronta') {
    if (vinculo.erro) marcarErro(vinculo.entradaId, null);
    return;
  }
  const laco = deps.lerLaco(vinculo.lacoId);
  if (!laco) {
    desvincular(vinculo.entradaId);
    await deps.apagarEntrada(vinculo.entradaId).catch(() => undefined);
    return;
  }
  try {
    await deps.atualizar(mudancaComTexto(laco, entrada.texto ?? '', deps.novoId));
  } catch {
    // A entrada segue na fila: o texto não se perde e a próxima tentativa aplica.
    marcarErro(vinculo.entradaId, 'O texto chegou, mas não deu para salvar no laço.');
    return;
  }
  desvincular(vinculo.entradaId);
  await deps.apagarEntrada(vinculo.entradaId).catch(() => undefined);
}
