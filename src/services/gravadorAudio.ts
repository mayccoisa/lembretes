import { LIMITE_SEGUNDOS_AUDIO } from '../contracts/transcricao';

/** Gravação pelo MediaRecorder do navegador ou do WebView do Tauri, em webm/opus. */
export interface Gravacao {
  parar: () => void;
  cancelar: () => void;
}

export interface ResultadoGravacao {
  audio: Blob;
  segundos: number;
}

export class PermissaoNegada extends Error {}
export class SemMicrofone extends Error {}

export function gravacaoDisponivel(): boolean {
  return typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia) && typeof MediaRecorder !== 'undefined';
}

export async function iniciarGravacao(
  aoTique: (segundos: number) => void,
  aoTerminar: (resultado: ResultadoGravacao) => void,
): Promise<Gravacao> {
  let fluxo: MediaStream;
  try {
    fluxo = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (erro) {
    const nome = (erro as { name?: string })?.name;
    if (nome === 'NotAllowedError' || nome === 'SecurityError') throw new PermissaoNegada();
    throw new SemMicrofone();
  }
  const tipo = MediaRecorder.isTypeSupported?.('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : 'audio/webm';
  const gravador = new MediaRecorder(fluxo, { mimeType: tipo, audioBitsPerSecond: 32_000 });
  const pedacos: Blob[] = [];
  const inicio = Date.now();
  let cancelado = false;
  const relogio = setInterval(() => {
    const segundos = (Date.now() - inicio) / 1000;
    aoTique(segundos);
    if (segundos >= LIMITE_SEGUNDOS_AUDIO) gravador.stop();
  }, 250);
  gravador.ondataavailable = (ev) => {
    if (ev.data.size > 0) pedacos.push(ev.data);
  };
  gravador.onstop = () => {
    clearInterval(relogio);
    fluxo.getTracks().forEach((faixa) => faixa.stop());
    if (cancelado) return;
    const segundos = Math.min(LIMITE_SEGUNDOS_AUDIO, (Date.now() - inicio) / 1000);
    aoTerminar({ audio: new Blob(pedacos, { type: tipo }), segundos });
  };
  gravador.start(1000);
  const parar = () => {
    if (gravador.state !== 'inactive') gravador.stop();
  };
  return {
    parar,
    cancelar: () => {
      cancelado = true;
      parar();
    },
  };
}

/** Duração de um arquivo de áudio lida pelo próprio navegador, sem decodificar tudo. */
export function medirDuracao(arquivo: Blob): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(arquivo);
    const elemento = new Audio();
    const fim = (valor: number | null) => {
      URL.revokeObjectURL(url);
      resolve(valor);
    };
    elemento.preload = 'metadata';
    elemento.onloadedmetadata = () => {
      if (Number.isFinite(elemento.duration)) return fim(elemento.duration);
      // webm do MediaRecorder chega sem duração; procurar o fim força o cálculo.
      elemento.ontimeupdate = () => {
        elemento.ontimeupdate = null;
        fim(Number.isFinite(elemento.duration) ? elemento.duration : null);
      };
      elemento.currentTime = 1e7;
    };
    elemento.onerror = () => fim(null);
    elemento.src = url;
  });
}
