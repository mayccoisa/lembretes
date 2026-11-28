/**
 * Estado das escritas do mural web, separado do fonteWebService para não puxar o
 * Firebase para o boot: cartão e selo leem daqui, a fonte escreve aqui.
 * Regra 6 do CLAUDE.md: escrita que falhou não some em silêncio, vira estado visível.
 */
export interface EstadoFonteWeb {
  /** Alterações guardadas neste navegador que ainda não chegaram à conta. */
  pendentes: number;
  /** Laços cujo texto já foi salvo mas a imagem não subiu. */
  imagensComFalha: ReadonlySet<string>;
  /** Alguma gravação do laço em si falhou (fica pendente até gravar). */
  gravacaoFalhou: boolean;
}

const vazio: EstadoFonteWeb = { pendentes: 0, imagensComFalha: new Set(), gravacaoFalhou: false };
let estado: EstadoFonteWeb = vazio;
let novaTentativa: (() => void) | null = null;
const ouvintes = new Set<() => void>();

export function lerEstadoFonteWeb(): EstadoFonteWeb {
  return estado;
}

export function assinarEstadoFonteWeb(aoMudar: () => void): () => void {
  ouvintes.add(aoMudar);
  return () => {
    ouvintes.delete(aoMudar);
  };
}

export function publicarEstadoFonteWeb(novo: EstadoFonteWeb | null): void {
  estado = novo ?? vazio;
  for (const ouvinte of ouvintes) ouvinte();
}

export function registrarNovaTentativaFonteWeb(tentar: (() => void) | null): void {
  novaTentativa = tentar;
}

export function tentarSalvarDeNovo(): void {
  novaTentativa?.();
}

export function estadoFonteWebComFalha(atual: EstadoFonteWeb = estado): boolean {
  return atual.gravacaoFalhou || atual.imagensComFalha.size > 0;
}
