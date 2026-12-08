import { lacoTemConteudoValido, type NovoLacoInput } from './laco';
import type { ExtensaoAudio } from './transcricao';

/**
 * Rascunho de lembrete: o que estava no compositor guardado para depois, com o áudio quando a
 * transcrição não deu certo. Mora neste aparelho (IndexedDB), separado por conta.
 */

/** Rascunhos guardados por conta; ao passar disso o mais antigo vai sozinho para a Entrada. */
export const LIMITE_RASCUNHOS = 10;

/** Conta sem login: os rascunhos ficam numa chave só deste aparelho. */
export const DONO_LOCAL = 'local';

export const AVISO_RASCUNHO_NA_ENTRADA = 'O rascunho mais antigo foi para a Entrada';

/** Linha que entra no laço quando o áudio do rascunho não pôde ir para a fila de transcrição. */
export const NOTA_AUDIO_SEM_TRANSCRICAO = 'Havia um áudio neste rascunho que não pôde ser transcrito.';

export interface AudioRascunho {
  audio: Blob;
  segundos: number;
  extensao: ExtensaoAudio;
}

export interface Rascunho {
  id: string;
  dono: string;
  /** Campos do compositor: título, modo, texto, itens, cor, tags, data, recorrência, fixado, pasta e imagem. */
  campos: NovoLacoInput;
  audio: AudioRascunho | null;
  criadoEm: string;
  atualizadoEm: string;
}

export function rascunhoTemConteudo(campos: NovoLacoInput, audio: AudioRascunho | null): boolean {
  return Boolean(audio) || lacoTemConteudoValido(campos);
}

/** Mais recente primeiro: é a ordem da lista. */
export function ordenarRascunhos(lista: readonly Rascunho[]): Rascunho[] {
  return [...lista].sort((a, b) => b.atualizadoEm.localeCompare(a.atualizadoEm));
}

/**
 * O que passa do limite, do mais antigo para o mais novo. "Mais antigo" é o que ficou mais tempo
 * sem ser mexido (atualizadoEm): um rascunho reaberto e guardado de novo volta para o fim da fila.
 */
export function rascunhosExcedentes(lista: readonly Rascunho[], limite = LIMITE_RASCUNHOS): Rascunho[] {
  if (lista.length <= limite) return [];
  return ordenarRascunhos(lista).slice(limite).reverse();
}

/** Começo do texto para a linha da lista. */
export function resumoRascunho(r: Pick<Rascunho, 'campos' | 'audio'>, maximo = 60): string {
  const c = r.campos;
  const itens = (c.itens ?? []).map((i) => i.texto.trim()).filter(Boolean).join(', ');
  const corpo = [c.titulo?.trim(), c.modo === 'checklist' ? itens : c.texto?.trim()].filter(Boolean).join(' · ');
  const frase = corpo || (c.imagemUrl ? 'Imagem' : r.audio ? 'Áudio sem texto' : 'Rascunho vazio');
  return frase.length > maximo ? `${frase.slice(0, maximo - 1).trimEnd()}…` : frase;
}

export function formatarDuracao(segundos: number): string {
  const s = Math.max(0, Math.round(segundos));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** "agora", "há 5 min", "há 3 h", "há 2 dias". */
export function haQuantoTempo(iso: string, agora: Date = new Date()): string {
  const min = Math.floor((agora.getTime() - new Date(iso).getTime()) / 60_000);
  if (!(min >= 1)) return 'agora';
  if (min < 60) return `há ${min} min`;
  const horas = Math.floor(min / 60);
  if (horas < 24) return `há ${horas} h`;
  const dias = Math.floor(horas / 24);
  return dias === 1 ? 'há 1 dia' : `há ${dias} dias`;
}

/**
 * Laço que nasce na Entrada a partir do rascunho que passou do limite. provisorio: o áudio
 * entrou na fila e esse texto espera por ele; null com áudio: a nota diz que havia um.
 */
export function camposParaEntrada(r: Rascunho, provisorio: string | null): NovoLacoInput {
  const campos: NovoLacoInput = { ...r.campos, estado: 'entrada' };
  if (!r.audio) return campos;
  const nota = provisorio ?? NOTA_AUDIO_SEM_TRANSCRICAO;
  if (campos.modo === 'checklist' && lacoTemConteudoValido(campos)) {
    // Lista: o texto que chegar vira item novo; sem fila, a nota entra como item.
    if (provisorio) return campos;
    return { ...campos, itens: [...(campos.itens ?? []), { id: `nota-${r.id}`, texto: nota, concluido: false }] };
  }
  const texto = campos.modo === 'checklist' ? '' : (campos.texto?.trim() ?? '');
  if (provisorio && texto) return campos;
  return { ...campos, modo: 'texto', texto: texto ? `${texto}\n\n${nota}` : nota };
}
