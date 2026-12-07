import { useSyncExternalStore, type ComponentType } from 'react';
import type { TagCadastrada } from '../contracts/cadastroTags';
import { normalizarTag, semAcento } from '../contracts/tagBase';
import { assinarSincronizacaoExterna } from '../services/lacosService';

/**
 * Loja reativa do cadastro de tags (ícone e tags vazias).
 * O serviço e o mapa de ícones entram por import dinâmico depois do primeiro desenho:
 * até carregar, chips e cartões saem sem ícone, como antes.
 */
type ComponenteIcone = ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;

interface EstadoCadastroTags {
  cadastro: TagCadastrada[];
  /** Nomes das tags cadastradas e não apagadas, com ou sem laço. */
  nomesVivos: string[];
  iconePorChave: Map<string, string>;
  mapa: Readonly<Record<string, ComponenteIcone>> | null;
  carregado: boolean;
}

let estado: EstadoCadastroTags = { cadastro: [], nomesVivos: [], iconePorChave: new Map(), mapa: null, carregado: false };
const ouvintes = new Set<() => void>();
let assinaturaIniciada = false;

function emitir(): void {
  for (const ouvinte of ouvintes) ouvinte();
}

const carregarServico = () => import('../services/cadastroTagsService');

export async function recarregarCadastroTags(): Promise<void> {
  // O contrato também vai por import dinâmico: importado estático, ele inteiro entraria no boot.
  const [{ listarCadastroTags }, { MAPA_ICONES_TAG }, { iconesPorChave, tagsVivas }] = await Promise.all([
    carregarServico(),
    import('../components/tags/mapaIconesTag'),
    import('../contracts/cadastroTags'),
  ]);
  const cadastro = await listarCadastroTags();
  estado = { cadastro, nomesVivos: tagsVivas(cadastro).map((tag) => tag.nome), iconePorChave: iconesPorChave(cadastro), mapa: MAPA_ICONES_TAG, carregado: true };
  emitir();
}

function aposPrimeiroDesenho(fn: () => void): void {
  if (typeof window === 'undefined') return fn();
  const ocioso = (window as Window & { requestIdleCallback?: (cb: () => void) => number }).requestIdleCallback;
  if (ocioso) ocioso(fn);
  else window.setTimeout(fn, 1);
}

function assinar(ouvinte: () => void): () => void {
  ouvintes.add(ouvinte);
  if (!assinaturaIniciada) {
    assinaturaIniciada = true;
    aposPrimeiroDesenho(() => void recarregarCadastroTags());
    assinarSincronizacaoExterna(() => void recarregarCadastroTags());
  }
  return () => ouvintes.delete(ouvinte);
}

const lerEstado = () => estado;

export function useCadastroTags(): EstadoCadastroTags {
  return useSyncExternalStore(assinar, lerEstado, lerEstado);
}

/** Componente do ícone da tag, ou null enquanto o cadastro não carregou ou a tag não tem ícone. */
export function useIconeTag(nome: string): ComponenteIcone | null {
  const { iconePorChave, mapa } = useCadastroTags();
  if (!mapa) return null;
  const id = iconePorChave.get(semAcento(normalizarTag(nome)));
  return id ? (mapa[id] ?? null) : null;
}
