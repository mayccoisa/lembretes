import { useEffect } from 'react';
import { encerrarFonteWeb, iniciarFonteWeb } from '../services/fonteWebService';
import { emWeb } from '../services/plataforma';

export const fonteWebNecessaria = emWeb();

/** Liga a fonte dos laços do mural web à conta da sessão e desliga ao sair. */
export function useFonteWeb(uid: string | null): void {
  useEffect(() => {
    if (!uid) {
      encerrarFonteWeb();
      return;
    }
    void iniciarFonteWeb(uid).catch(() => {});
    return () => encerrarFonteWeb();
  }, [uid]);
}

export function ControladorFonteWeb({ uid }: { uid: string | null }) {
  useFonteWeb(uid);
  return null;
}
