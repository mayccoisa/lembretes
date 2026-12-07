import type { CorFita } from './laco';
import { normalizarTag, semAcento } from './tagBase';

/** Ordem fixa das fitas para as tags. Mudar a ordem recolore todas as tags já vistas pelo usuário. */
const FITAS_DAS_TAGS: ReadonlyArray<CorFita> = ['carmim', 'ambar', 'salvia', 'ceu', 'lavanda', 'pessego'];

/**
 * Cor fixa de uma tag, derivada só do nome: o mesmo nome (sem diferença de caixa,
 * acento ou "#") sai sempre na mesma fita, em qualquer aparelho, sem gravar nada.
 */
export function corDaTag(nome: string): CorFita {
  const chave = semAcento(normalizarTag(nome)).toLowerCase();
  // FNV-1a de 32 bits: estável entre execuções e barato.
  let hash = 0x811c9dc5;
  for (let i = 0; i < chave.length; i++) {
    hash ^= chave.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  // Mistura final: os bits baixos do FNV-1a repetem muito em nomes curtos (5 tags caíam em 2 cores).
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x7feb352d);
  hash ^= hash >>> 15;
  hash = Math.imul(hash, 0x846ca68b);
  hash ^= hash >>> 16;
  return FITAS_DAS_TAGS[(hash >>> 0) % FITAS_DAS_TAGS.length];
}

/** Fundo e texto da pílula de uma tag, nos tokens da fita (T-21: nada de hex fora de tokens.css). */
export function estiloDaTag(nome: string): { backgroundColor: string; color: string; borderColor: string } {
  const cor = corDaTag(nome);
  return { backgroundColor: `var(--fita-${cor}-bg)`, color: `var(--fita-${cor}-no)`, borderColor: `var(--fita-${cor}-borda)` };
}
