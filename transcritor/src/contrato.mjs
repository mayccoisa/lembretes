// Contrato da fila de transcrição. A fonte em texto é docs/TRANSCRICAO.md; as regras do
// Firebase (firestore.rules e storage.rules) repetem estes números e precisam andar juntas.

export const COLECAO = 'transcricoes';
// Planos da voz: espelho de src/contracts/planoVoz.ts. Conta sem documento em assinaturas é gratuita.
export const COLECAO_ASSINATURAS = 'assinaturas';
export const COLECAO_USO_VOZ = 'usoVoz';
export const PLANOS = Object.freeze(['gratuito', 'ilimitado']);
export const LIMITE_GRATUITO_MES = 10;
export const MENSAGEM_COTA_ESGOTADA = 'Você já usou as 10 gravações gratuitas deste mês. Elas voltam no dia 1.';

export const STATUS = Object.freeze({
  NA_FILA: 'na_fila',
  TRANSCREVENDO: 'transcrevendo',
  PRONTA: 'pronta',
  ERRO: 'erro',
});

/** Transições permitidas. O cliente só cria em na_fila; o resto é do transcritor. */
export const TRANSICOES = Object.freeze({
  [STATUS.NA_FILA]: [STATUS.TRANSCREVENDO, STATUS.ERRO],
  [STATUS.TRANSCREVENDO]: [STATUS.PRONTA, STATUS.ERRO, STATUS.NA_FILA],
  [STATUS.PRONTA]: [],
  [STATUS.ERRO]: [],
});

export const LIMITE_SEGUNDOS = 120;
/** Folga sobre a duração real medida, para o arredondamento do gravador. */
export const TOLERANCIA_SEGUNDOS = 1;
export const LIMITE_BYTES = 3 * 1024 * 1024;
export const EXTENSOES = Object.freeze(['webm', 'ogg', 'opus', 'mp3', 'm4a', 'wav']);
export const MAX_TENTATIVAS = 3;
export const LIMPEZA_HORAS = 24;
export const IDIOMA = 'pt';

export function podeTransitar(de, para) {
  return (TRANSICOES[de] ?? []).includes(para);
}

export function caminhoAudio(uid, id, extensao) {
  if (!EXTENSOES.includes(extensao)) throw new Error(`Extensão de áudio não aceita: ${extensao}`);
  return `${COLECAO}/${uid}/${id}.${extensao}`;
}

/** Confere a entrada que chegou da fila antes de gastar GPU com ela. Devolve a mensagem de erro ou null. */
export function validarEntrada(id, dados) {
  if (!dados || typeof dados.uid !== 'string' || !dados.uid) return 'Entrada sem uid.';
  if (typeof dados.caminhoAudio !== 'string') return 'Entrada sem caminho do áudio.';
  const esperado = new RegExp(`^${COLECAO}/${dados.uid}/${id}\\.(${EXTENSOES.join('|')})$`);
  if (!esperado.test(dados.caminhoAudio)) return 'O caminho do áudio não pertence a esta entrada.';
  const duracao = dados.duracaoDeclarada;
  if (typeof duracao !== 'number' || !(duracao > 0)) return 'Duração declarada inválida.';
  if (duracao > LIMITE_SEGUNDOS) return mensagemDuracao(duracao);
  return null;
}

export function mensagemDuracao(segundos) {
  return `O áudio tem ${Math.round(segundos)} s e o limite é de 2 minutos. Grave um trecho mais curto.`;
}

/** Chave do mês no calendário UTC, 'AAAA-MM'. A mesma conta das regras e do app. */
export function mesReferencia(data) {
  const mes = data.getUTCMonth() + 1;
  return `${data.getUTCFullYear()}-${mes < 10 ? '0' : ''}${mes}`;
}

export function planoDe(valor) {
  return valor === 'ilimitado' ? 'ilimitado' : 'gratuito';
}

/** Gratuito com 10 ou mais transcritas no mês não ganha mais uma. */
export function cotaEsgotada(plano, usadasNoMes) {
  return planoDe(plano) === 'gratuito' && (Number(usadasNoMes) || 0) >= LIMITE_GRATUITO_MES;
}
