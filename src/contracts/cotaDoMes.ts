/** Frases da cota com o mês por extenso. Fora do boot: só o painel de voz e a barrinha usam. */
import { LIMITE_GRATUITO_MES, type CotaVoz } from './planoVoz';

const MESES = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];

/** Nome do mês corrente e do seguinte, em minúsculas. */
export function mesesDaCota(agora: Date): { atual: string; seguinte: string; numeroSeguinte: number } {
  const m = agora.getMonth();
  return { atual: MESES[m], seguinte: MESES[(m + 1) % 12], numeroSeguinte: ((m + 1) % 12) + 1 };
}

/** Rodapé do compositor: "7 de 10 gravações em dezembro". Null no ilimitado. */
export function fraseCotaDoMes(cota: CotaVoz, agora: Date): string | null {
  if (cota.limite === null) return null;
  return `${Math.min(cota.usadas, cota.limite)} de ${cota.limite} gravações em ${mesesDaCota(agora).atual}`;
}

/** Cota esgotada: "As 10 gravações de dezembro acabaram. Voltam em 1º de janeiro." */
export function fraseCotaEsgotadaDoMes(agora: Date): string {
  const { atual, seguinte } = mesesDaCota(agora);
  return `As ${LIMITE_GRATUITO_MES} gravações de ${atual} acabaram. Voltam em 1º de ${seguinte}.`;
}

/** Versão curta para a barrinha: "Voltam em 1º/1". */
export function fraseCotaEsgotadaCurta(agora: Date): string {
  return `Voltam em 1º/${mesesDaCota(agora).numeroSeguinte}`;
}
