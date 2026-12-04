import { useSyncExternalStore } from 'react';

/** Mesmo corte da variante `celular` de src/theme/tokens.css. */
export const CONSULTA_TELA_ESTREITA = '(max-width: 640px)';

function consulta(): MediaQueryList | null {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia(CONSULTA_TELA_ESTREITA)
    : null;
}

function assinar(aoMudar: () => void): () => void {
  const lista = consulta();
  lista?.addEventListener('change', aoMudar);
  return () => lista?.removeEventListener('change', aoMudar);
}

/** Verdadeiro abaixo de 640px: o layout de celular. No PC e nos testes sem matchMedia, falso. */
export function useTelaEstreita(): boolean {
  return useSyncExternalStore(assinar, () => consulta()?.matches ?? false, () => false);
}
