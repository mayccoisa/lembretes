// Espelho no app do contrato da fila (transcritor/src/contrato.mjs e docs/TRANSCRICAO.md).
// Mudou um número aqui, mudam o contrato, as regras do Firebase e o transcritor.

export const COLECAO_TRANSCRICOES = 'transcricoes';
export const LIMITE_SEGUNDOS_AUDIO = 120;
export const TOLERANCIA_SEGUNDOS_AUDIO = 1;
/** Nos últimos segundos do limite a gravação avisa que vai cortar (A-2). */
export const AVISO_SEGUNDOS_RESTANTES = 15;
export const LIMITE_BYTES_AUDIO = 3 * 1024 * 1024;
export const EXTENSOES_AUDIO = ['webm', 'ogg', 'opus', 'mp3', 'm4a', 'wav'] as const;
export type ExtensaoAudio = (typeof EXTENSOES_AUDIO)[number];

/** Marcador do laço que nasceu de uma transcrição com o compositor já fechado. */
export const CANAL_ORIGEM_TRANSCRITO = 'Transcrito por voz';

export type StatusFila = 'na_fila' | 'transcrevendo' | 'pronta' | 'erro';

export interface EntradaFila {
  status: StatusFila;
  texto: string | null;
  erro: string | null;
}

export type EtapaTranscricao =
  | { etapa: 'parado' }
  | { etapa: 'gravando'; segundos: number }
  | { etapa: 'enviando' }
  /** segundos: duração do áudio que espera na fila; some quando a fila vem de outra sessão. */
  | { etapa: 'na_fila'; segundos?: number }
  | { etapa: 'transcrevendo' }
  | { etapa: 'pronto' }
  | { etapa: 'erro'; mensagem: string; podeRepetir: boolean };

export function extensaoDoAudio(nome: string, tipo: string): ExtensaoAudio | null {
  const porNome = nome.toLowerCase().split('.').pop() ?? '';
  if ((EXTENSOES_AUDIO as readonly string[]).includes(porNome)) return porNome as ExtensaoAudio;
  const porTipo = tipo.toLowerCase().split(';')[0].split('/')[1] ?? '';
  if (porTipo === 'mpeg') return 'mp3';
  if (porTipo === 'mp4' || porTipo === 'x-m4a') return 'm4a';
  if (porTipo === 'x-wav' || porTipo === 'wave') return 'wav';
  return (EXTENSOES_AUDIO as readonly string[]).includes(porTipo) ? (porTipo as ExtensaoAudio) : null;
}

export function ehArquivoDeAudio(arquivo: { type: string; name: string }): boolean {
  return arquivo.type.startsWith('audio/') || extensaoDoAudio(arquivo.name, '') !== null;
}

/** Confere o arquivo antes de subir. Devolve a frase de recusa ou null. */
export function recusaDoAudio(bytes: number, segundos: number | null, extensao: ExtensaoAudio | null): string | null {
  if (!extensao) return `Formato de áudio não aceito. Use ${EXTENSOES_AUDIO.join(', ')}.`;
  if (bytes > LIMITE_BYTES_AUDIO) {
    const mb = (bytes / (1024 * 1024)).toFixed(1).replace('.', ',');
    return `O arquivo tem ${mb} MB e o limite é de 3 MB. Envie um trecho mais curto.`;
  }
  if (segundos === null || !(segundos > 0)) return 'Não deu para medir a duração deste áudio. Tente outro arquivo.';
  if (segundos > LIMITE_SEGUNDOS_AUDIO + TOLERANCIA_SEGUNDOS_AUDIO) {
    return `O áudio tem ${Math.round(segundos)} s e o limite é de 2 minutos. Envie um trecho mais curto.`;
  }
  return null;
}

export function formatarTempo(segundos: number): string {
  const s = Math.max(0, Math.floor(segundos));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Segundos inteiros que faltam para o corte, ou null enquanto ainda não é hora de avisar. */
export function segundosRestantesParaAviso(segundos: number): number | null {
  const restam = Math.max(0, Math.ceil(LIMITE_SEGUNDOS_AUDIO - segundos));
  return restam <= AVISO_SEGUNDOS_RESTANTES ? restam : null;
}
