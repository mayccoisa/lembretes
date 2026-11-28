import { useSyncExternalStore } from 'react';
import {
  assinarEstadoFonteWeb,
  estadoFonteWebComFalha,
  lerEstadoFonteWeb,
  tentarSalvarDeNovo,
  type EstadoFonteWeb,
} from '../services/estadoFonteWeb';

/** Estado das escritas do mural web (pendentes e falhas), para o cartão e o selo. */
export function useEstadoFonteWeb(): EstadoFonteWeb & { comFalha: boolean; tentarDeNovo: () => void } {
  const estado = useSyncExternalStore(assinarEstadoFonteWeb, lerEstadoFonteWeb, lerEstadoFonteWeb);
  return { ...estado, comFalha: estadoFonteWebComFalha(estado), tentarDeNovo: tentarSalvarDeNovo };
}
