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

/** Nível da voz entre 0 e 1 a partir de amostras de 8 bits centradas em 128 (RMS com ganho). */
export function nivelDasAmostras(amostras: ArrayLike<number>): number {
  if (amostras.length === 0) return 0;
  let soma = 0;
  for (let i = 0; i < amostras.length; i++) {
    const v = (amostras[i] - 128) / 128;
    soma += v * v;
  }
  // Fala comum fica em RMS 0,05 a 0,3; o ganho leva isso para a metade de cima da escala.
  return Math.min(1, Math.sqrt(soma / amostras.length) * 4);
}

/** Lê o nível da voz no mesmo MediaStream da gravação. Devolve a função que desliga. */
function medirNivel(fluxo: MediaStream, aoNivel: (nivel: number) => void): () => void {
  const Contexto =
    typeof window !== 'undefined'
      ? (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext)
      : undefined;
  if (!Contexto) return () => undefined;
  let contexto: AudioContext;
  try {
    contexto = new Contexto();
  } catch {
    return () => undefined;
  }
  const analisador = contexto.createAnalyser();
  analisador.fftSize = 512;
  const fonte = contexto.createMediaStreamSource(fluxo);
  fonte.connect(analisador);
  const amostras = new Uint8Array(analisador.fftSize);
  const relogio = setInterval(() => {
    analisador.getByteTimeDomainData(amostras);
    aoNivel(nivelDasAmostras(amostras));
  }, 100);
  return () => {
    clearInterval(relogio);
    fonte.disconnect();
    void contexto.close().catch(() => undefined);
    aoNivel(0);
  };
}

export async function iniciarGravacao(
  aoTique: (segundos: number) => void,
  aoTerminar: (resultado: ResultadoGravacao) => void,
  aoNivel?: (nivel: number) => void,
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
  const desligarNivel = aoNivel ? medirNivel(fluxo, aoNivel) : () => undefined;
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
    desligarNivel();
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
