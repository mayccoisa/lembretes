/** Estado da pílula da barrinha flutuante: atrasado vence o do dia, e sem nenhum diz "nada hoje". */
export type TomPilula = 'atrasados' | 'hoje' | 'nada';

export interface PilulaBarrinha {
  tom: TomPilula;
  /** Número em destaque; null quando não há número ("nada hoje"). */
  numero: number | null;
  texto: string;
}

function inteiroNaoNegativo(n: number): number {
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

export function pilulaDaBarrinha(hoje: number, atrasados: number): PilulaBarrinha {
  const h = inteiroNaoNegativo(hoje);
  const a = inteiroNaoNegativo(atrasados);
  if (a > 0) {
    return { tom: 'atrasados', numero: a, texto: a === 1 ? 'atrasado' : 'atrasados' };
  }
  if (h > 0) return { tom: 'hoje', numero: h, texto: 'hoje' };
  return { tom: 'nada', numero: null, texto: 'nada hoje' };
}

/**
 * O total da barrinha aparece só como número; o rótulo vai para o leitor de tela e para a dica.
 * Por extenso ("40 no total") ele pedia 250px numa barra de 208 e era cortado.
 */
export function rotuloTotalBarrinha(total: number): string {
  const t = inteiroNaoNegativo(total);
  return `${t} ${t === 1 ? 'laço ativo' : 'laços ativos'}`;
}

export type AparenciaAtalho = 'barrinha' | 'circulo';
export const APARENCIA_ATALHO_PADRAO: AparenciaAtalho = 'barrinha';

export function normalizarAparencia(valor: unknown): AparenciaAtalho {
  return valor === 'circulo' ? 'circulo' : 'barrinha';
}

/**
 * Tamanho lógico da janela do atalho em cada aparência. Espelhado em `tamanho_widget` (src-tauri/src/lib.rs)
 * e na janela `widget` do tauri.conf.json; o teste do contrato confere os três.
 * A barrinha mede 228: o pior caso medido no Windows ("99 atrasados" com total 999) pede 216px de conteúdo.
 */
export function tamanhoJanelaAtalho(aparencia: AparenciaAtalho): { largura: number; altura: number } {
  return aparencia === 'circulo' ? { largura: 52, altura: 52 } : { largura: 228, altura: 48 };
}

/** Largura da barrinha desenhada: a janela menos 2px de folga de cada lado para a sombra. */
export const LARGURA_BARRINHA = tamanhoJanelaAtalho('barrinha').largura - 4;
