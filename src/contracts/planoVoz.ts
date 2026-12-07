// Planos da gravação de voz (docs/TRANSCRICAO.md, "Quem pode"). O transcritor repete estes
// números em transcritor/src/contrato.mjs e o firestore.rules repete o limite e o cálculo do mês.

export type PlanoVoz = 'gratuito' | 'ilimitado';

export const COLECAO_ASSINATURAS = 'assinaturas';
export const COLECAO_USO_VOZ = 'usoVoz';
export const LIMITE_GRATUITO_MES = 10;
export const MENSAGEM_COTA_ESGOTADA = 'Você já usou as 10 gravações gratuitas deste mês. Elas voltam no dia 1.';

/** Chave do mês no calendário UTC, 'AAAA-MM'. A mesma conta nas regras e no transcritor. */
export function mesReferencia(data: Date): string {
  const mes = data.getUTCMonth() + 1;
  return `${data.getUTCFullYear()}-${mes < 10 ? '0' : ''}${mes}`;
}

/** Documento ausente ou com valor estranho vira gratuito: é o plano de quem nunca assinou. */
export function planoDe(valor: unknown): PlanoVoz {
  return valor === 'ilimitado' ? 'ilimitado' : 'gratuito';
}

export interface CotaVoz {
  plano: PlanoVoz;
  usadas: number;
  /** null no ilimitado. */
  limite: number | null;
  /** null no ilimitado. */
  restantes: number | null;
  esgotada: boolean;
}

export function calcularCota(plano: PlanoVoz, usadasNoMes: number): CotaVoz {
  const usadas = Number.isFinite(usadasNoMes) && usadasNoMes > 0 ? Math.floor(usadasNoMes) : 0;
  if (plano === 'ilimitado') return { plano, usadas, limite: null, restantes: null, esgotada: false };
  const restantes = Math.max(0, LIMITE_GRATUITO_MES - usadas);
  return { plano, usadas, limite: LIMITE_GRATUITO_MES, restantes, esgotada: restantes === 0 };
}

/** Texto curto perto do microfone. Só o gratuito tem contador. */
export function fraseCota(cota: CotaVoz): string | null {
  if (cota.limite === null) return null;
  if (cota.esgotada) return MENSAGEM_COTA_ESGOTADA;
  return `${Math.min(cota.usadas, cota.limite)} de ${cota.limite} gravações este mês`;
}
