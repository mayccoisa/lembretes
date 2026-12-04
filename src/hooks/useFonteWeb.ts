import { useEffect } from 'react';
import { encerrarFonteWeb, iniciarFonteWeb } from '../services/fonteWebService';
import { emWeb } from '../services/plataforma';

export const fonteWebNecessaria = emWeb();

function escoarCapturas(): void {
  void import('../services/capturaService')
    .then((m) => m.escoarCapturas())
    .catch((erro: unknown) => console.warn('Falha ao enviar as capturas do celular', erro));
}

/** Liga a fonte dos laços do mural web à conta da sessão e desliga ao sair. */
export function useFonteWeb(uid: string | null): void {
  useEffect(() => {
    if (!uid) {
      encerrarFonteWeb();
      return;
    }
    // Com a conta pronta, o que o compartilhar guardou no celular segue para a Entrada.
    void iniciarFonteWeb(uid).then(escoarCapturas, () => {});
    window.addEventListener('online', escoarCapturas);
    return () => {
      window.removeEventListener('online', escoarCapturas);
      encerrarFonteWeb();
    };
  }, [uid]);
}

export function ControladorFonteWeb({ uid }: { uid: string | null }) {
  useFonteWeb(uid);
  return null;
}
