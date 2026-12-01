import type { EtapaTranscricao } from './transcricao';

/** Clique longo no dedo que começa a gravar (A-6). */
export const MS_CLIQUE_LONGO = 400;
/** Distância em px que transforma o aperto em arraste (RN-05). */
export const PX_ARRASTE = 4;
/** Apertos do atalho mais próximos que isso contam como repique da tecla, não como segundo aperto. */
export const MS_REPIQUE_ATALHO = 300;

/** Combinação do atalho do mural, registrada no Rust: a de voz não pode repetir. */
export const ATALHO_MURAL = 'Control+Alt+L';

export type AcaoAtalhoVoz = 'gravar' | 'parar' | 'ocupado' | 'indisponivel';

/**
 * O que um aperto do atalho de voz faz (A-5). Alternar: parado grava, gravando para.
 * Com áudio ainda a caminho do texto, não abre outra gravação: a fila guarda uma entrada por vez.
 */
export function acaoDoAtalhoVoz(etapa: EtapaTranscricao, disponivel: boolean): AcaoAtalhoVoz {
  if (!disponivel) return 'indisponivel';
  switch (etapa.etapa) {
    case 'gravando':
      return 'parar';
    case 'enviando':
    case 'na_fila':
    case 'transcrevendo':
      return 'ocupado';
    default:
      return 'gravar';
  }
}

/** Filtra o repique: só vale o aperto que chega depois de MS_REPIQUE_ATALHO do anterior. */
export function apertoValido(ultimoAperto: number | null, agora: number): boolean {
  return ultimoAperto === null || agora - ultimoAperto >= MS_REPIQUE_ATALHO;
}

export type EstadoGesto = 'ocioso' | 'pressionado' | 'arrastando' | 'segurando';

export type EventoGesto =
  | { tipo: 'pressionar' }
  | { tipo: 'mover'; distancia: number }
  | { tipo: 'segurou' }
  | { tipo: 'soltar' }
  | { tipo: 'cancelar' };

export type EfeitoGesto = 'arrastar' | 'iniciar_gravacao' | 'parar_gravacao' | 'clique' | null;

/**
 * Distingue clique curto, arraste e clique longo no dedo (A-6 e RN-05).
 * O temporizador de MS_CLIQUE_LONGO dispara "segurou"; mexer mais que PX_ARRASTE antes disso vira arraste.
 * Depois que a gravação começou, mexer o ponteiro não vira arraste: só soltar para.
 */
export function proximoGesto(
  estado: EstadoGesto,
  evento: EventoGesto,
): { estado: EstadoGesto; efeito: EfeitoGesto } {
  switch (evento.tipo) {
    case 'pressionar':
      return { estado: 'pressionado', efeito: null };
    case 'mover':
      if (estado === 'pressionado' && evento.distancia > PX_ARRASTE) return { estado: 'arrastando', efeito: 'arrastar' };
      return { estado, efeito: null };
    case 'segurou':
      if (estado === 'pressionado') return { estado: 'segurando', efeito: 'iniciar_gravacao' };
      return { estado, efeito: null };
    case 'soltar':
      if (estado === 'pressionado') return { estado: 'ocioso', efeito: 'clique' };
      if (estado === 'segurando') return { estado: 'ocioso', efeito: 'parar_gravacao' };
      return { estado: 'ocioso', efeito: null };
    case 'cancelar':
      return { estado: 'ocioso', efeito: estado === 'segurando' ? 'parar_gravacao' : null };
  }
}

const MODIFICADORES: ReadonlyArray<{ chave: 'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey'; nome: string }> = [
  { chave: 'ctrlKey', nome: 'Control' },
  { chave: 'altKey', nome: 'Alt' },
  { chave: 'shiftKey', nome: 'Shift' },
  { chave: 'metaKey', nome: 'Super' },
];

export interface TeclaPressionada {
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  metaKey: boolean;
  code: string;
}

/**
 * Converte a tecla apertada no campo de configuração em atalho do plugin global-shortcut.
 * Exige pelo menos um modificador e uma letra, número ou F1 a F12; senão devolve null.
 */
export function atalhoDaTecla(tecla: TeclaPressionada): string | null {
  const mods = MODIFICADORES.filter((m) => tecla[m.chave]).map((m) => m.nome);
  if (mods.length === 0) return null;
  let principal: string | null = null;
  if (/^Key[A-Z]$/.test(tecla.code)) principal = tecla.code.slice(3);
  else if (/^Digit[0-9]$/.test(tecla.code)) principal = tecla.code.slice(5);
  else if (/^F([1-9]|1[0-2])$/.test(tecla.code)) principal = tecla.code;
  if (!principal) return null;
  return [...mods, principal].join('+');
}

/** Rótulo curto para a tela: "Control+Alt+M" vira "Ctrl+Alt+M". */
export function rotuloDoAtalho(atalho: string): string {
  return atalho.replace(/\bControl\b/g, 'Ctrl').replace(/\bSuper\b/g, 'Win');
}
