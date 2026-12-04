import { useSyncExternalStore } from 'react';
import { FILTRO_TODAS, rotuloFiltroPasta, type FiltroPasta, type Pasta } from '../contracts/pastas';
import { assinarSincronizacaoExterna } from '../services/lacosService';
import { apagarPasta, criarPasta, listarPastas, renomearPasta } from '../services/pastasService';
import { recarregarCacheLacos } from './useLacos';

/**
 * Loja reativa das pastas (T-02), no padrão de useLacos. O filtro de pasta vive só em memória:
 * toda abertura começa em "Todas", sem persistir.
 */
interface EstadoPastas {
  pastas: Pasta[];
  idsVivos: ReadonlySet<string>;
  carregado: boolean;
  filtro: FiltroPasta;
}

let estado: EstadoPastas = { pastas: [], idsVivos: new Set(), carregado: false, filtro: FILTRO_TODAS };
const ouvintes = new Set<() => void>();
let assinaturaIniciada = false;

function emitir(): void {
  for (const fn of ouvintes) fn();
}

/** Filtro que aponta para pasta que deixou de existir volta para "Todas". */
function filtroValido(filtro: FiltroPasta, idsVivos: ReadonlySet<string>): FiltroPasta {
  return filtro.tipo === 'pasta' && !idsVivos.has(filtro.id) ? FILTRO_TODAS : filtro;
}

export async function recarregarPastas(): Promise<void> {
  let pastas: Pasta[];
  try {
    pastas = await listarPastas();
  } catch (erro) {
    console.warn('Falha ao ler as pastas', erro);
    return;
  }
  const idsVivos = new Set(pastas.map((pasta) => pasta.id));
  estado = { pastas, idsVivos, carregado: true, filtro: filtroValido(estado.filtro, idsVivos) };
  emitir();
}

function assinar(ouvinte: () => void): () => void {
  if (!assinaturaIniciada) {
    assinaturaIniciada = true;
    void recarregarPastas();
    assinarSincronizacaoExterna(() => void recarregarPastas());
  }
  ouvintes.add(ouvinte);
  return () => {
    ouvintes.delete(ouvinte);
  };
}

function obterSnapshot(): EstadoPastas {
  return estado;
}

export function definirFiltroPasta(filtro: FiltroPasta): void {
  estado = { ...estado, filtro: filtroValido(filtro, estado.idsVivos) };
  emitir();
}

/** Só para teste: volta a loja ao estado inicial. */
export function resetarPastasParaTeste(): void {
  estado = { pastas: [], idsVivos: new Set(), carregado: false, filtro: FILTRO_TODAS };
}

export function lerEstadoPastas(): EstadoPastas {
  return estado;
}

async function criar(nome: string): Promise<Pasta> {
  const pasta = await criarPasta(nome);
  await recarregarPastas();
  return pasta;
}

async function renomear(id: string, nome: string): Promise<Pasta> {
  const pasta = await renomearPasta(id, nome);
  await recarregarPastas();
  return pasta;
}

/** Os laços da pasta voltam para Sem pasta: recarrega as pastas e os laços. */
async function apagar(id: string): Promise<void> {
  await apagarPasta(id);
  await Promise.all([recarregarPastas(), recarregarCacheLacos(true)]);
}

export function usePastas() {
  const atual = useSyncExternalStore(assinar, obterSnapshot, obterSnapshot);
  return {
    pastas: atual.pastas,
    idsPastasVivas: atual.idsVivos,
    carregado: atual.carregado,
    filtroPasta: atual.filtro,
    rotuloFiltro: rotuloFiltroPasta(atual.filtro, atual.pastas),
    definirFiltroPasta,
    criarPasta: criar,
    renomearPasta: renomear,
    apagarPasta: apagar,
  };
}
