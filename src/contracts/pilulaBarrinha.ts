/** Estado da pílula da barrinha flutuante: atrasado vence o do dia, e sem nenhum diz "nada hoje". */
export type TomPilula = 'atrasados' | 'hoje' | 'nada';

export interface PilulaBarrinha {
  tom: TomPilula;
  /** Número em destaque; null quando não há número ("nada hoje"). */
  numero: number | null;
  texto: string;
  /** Com atrasados o total mostra só o número, para caber na barra. */
  totalSoNumero: boolean;
  textoTotal: string;
}

function inteiroNaoNegativo(n: number): number {
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

export function pilulaDaBarrinha(hoje: number, atrasados: number): PilulaBarrinha {
  const h = inteiroNaoNegativo(hoje);
  const a = inteiroNaoNegativo(atrasados);
  if (a > 0) {
    return { tom: 'atrasados', numero: a, texto: a === 1 ? 'atrasado' : 'atrasados', totalSoNumero: true, textoTotal: '' };
  }
  const textoTotal = 'no total';
  if (h > 0) return { tom: 'hoje', numero: h, texto: 'hoje', totalSoNumero: false, textoTotal };
  return { tom: 'nada', numero: null, texto: 'nada hoje', totalSoNumero: false, textoTotal };
}

export type AparenciaAtalho = 'barrinha' | 'circulo';
export const APARENCIA_ATALHO_PADRAO: AparenciaAtalho = 'barrinha';

export function normalizarAparencia(valor: unknown): AparenciaAtalho {
  return valor === 'circulo' ? 'circulo' : 'barrinha';
}

/** Tamanho lógico da janela do atalho em cada aparência. */
export function tamanhoJanelaAtalho(aparencia: AparenciaAtalho): { largura: number; altura: number } {
  return aparencia === 'circulo' ? { largura: 52, altura: 52 } : { largura: 212, altura: 48 };
}
