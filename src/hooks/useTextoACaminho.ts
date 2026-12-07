import { useSyncExternalStore } from 'react';
import { desvincular, listarVinculos, marcarErro, observarVinculos, type VinculoTexto } from '../services/textoACaminhoService';

export interface TextoACaminho {
  vinculo: VinculoTexto;
  /** Volta a esperar a entrada (zera o erro; o ouvinte do app escuta de novo). */
  tentarDeNovo: () => void;
  /** Esquece o texto que viria; o laço fica como está. */
  desistir: () => void;
}

/** Laço amarrado com a transcrição ainda na fila: devolve o vínculo, ou null. */
export function useTextoACaminho(lacoId: string): TextoACaminho | null {
  const vinculos = useSyncExternalStore(observarVinculos, listarVinculos, listarVinculos);
  const vinculo = vinculos.find((v) => v.lacoId === lacoId);
  if (!vinculo) return null;
  return {
    vinculo,
    tentarDeNovo: () => marcarErro(vinculo.entradaId, null),
    desistir: () => desvincular(vinculo.entradaId),
  };
}

/** Todos os vínculos, para o ouvinte do app. */
export function useVinculosTexto(): VinculoTexto[] {
  return useSyncExternalStore(observarVinculos, listarVinculos, listarVinculos);
}
