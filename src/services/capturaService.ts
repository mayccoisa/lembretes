import { montarCapturas } from '../contracts/captura';
import { aguardarEnvio, aguardarFonteWeb } from './fonteWebService';
import { confirmarCaptura, escoarFila, lerCaptura, removerCaptura, type RegistroCaptura } from './filaCapturaService';
import { criarLaco } from './lacosService';

export { confirmarCaptura, lerCaptura, type RegistroCaptura };

/** Fechar a captura sem guardar descarta o registro não confirmado da fila. */
export function descartarCaptura(id: string): Promise<void> {
  return removerCaptura(id);
}

function blobParaDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolver, rejeitar) => {
    const leitor = new FileReader();
    leitor.onload = () => resolver(String(leitor.result ?? ''));
    leitor.onerror = () => rejeitar(new Error('Não foi possível ler a imagem compartilhada.'));
    leitor.readAsDataURL(blob);
  });
}

function extensaoDe(blob: Blob): string {
  return blob.type.split('/')[1]?.replace('jpeg', 'jpg') || 'png';
}

/** Cria os laços de um registro, um por imagem, com chave externa estável contra envio dobrado. */
async function enviarRegistro(registro: RegistroCaptura): Promise<string[]> {
  const entradas = montarCapturas({ ...registro, imagensCount: registro.imagens.length });
  const ids: string[] = [];
  for (const [indice, entrada] of entradas.entries()) {
    const imagem = registro.imagens[indice];
    const laco = await criarLaco(
      {
        ...entrada,
        imagemUrl: imagem ? await blobParaDataUrl(imagem) : null,
        imagemNome: imagem ? `captura-${indice + 1}.${extensaoDe(imagem)}` : null,
        chaveExterna: `captura:${registro.id}:${indice}`,
      },
      false,
    );
    ids.push(laco.id);
  }
  return ids;
}

let escoando: Promise<number> | null = null;

/** Manda para a conta o que foi confirmado no celular. Sem conta aberta ou sem rede, espera. */
export function escoarCapturas(): Promise<number> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return Promise.resolve(0);
  escoando ??= (async () => {
    if (!(await aguardarFonteWeb())) return 0;
    return escoarFila({ enviar: enviarRegistro, aguardar: aguardarEnvio });
  })().finally(() => {
    escoando = null;
  });
  return escoando;
}
