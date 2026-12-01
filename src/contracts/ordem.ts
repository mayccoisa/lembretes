/**
 * Índice fracionário em base 62 da ordem manual (decisão O-1 do plano de usabilidade).
 *
 * Cada laço guarda uma chave de texto; a ordem é a comparação simples de string (código de
 * caractere, nunca `localeCompare`). Mover um cartão gera uma chave nova entre as duas vizinhas
 * e regrava só ele. Nenhuma chave termina no dígito zero, o que garante que sempre existe espaço
 * antes de qualquer chave.
 */

const DIGITOS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const BASE = DIGITOS.length;

export function compararOrdem(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

export function chaveOrdemValida(chave: unknown): chave is string {
  if (typeof chave !== 'string' || chave.length === 0) return false;
  if (chave.endsWith(DIGITOS[0])) return false;
  for (const c of chave) {
    if (!DIGITOS.includes(c)) return false;
  }
  return true;
}

function pontoMedio(a: string, b: string | null): string {
  if (b !== null) {
    let n = 0;
    while ((a[n] ?? DIGITOS[0]) === b[n]) n += 1;
    if (n > 0) return b.slice(0, n) + pontoMedio(a.slice(n), b.slice(n));
  }
  const digitoA = a ? DIGITOS.indexOf(a[0]) : 0;
  const digitoB = b !== null ? DIGITOS.indexOf(b[0]) : BASE;
  if (digitoB - digitoA > 1) {
    return DIGITOS[Math.round((digitoA + digitoB) / 2)];
  }
  if (b !== null && b.length > 1) return b.slice(0, 1);
  return DIGITOS[digitoA] + pontoMedio(a.slice(1), null);
}

/**
 * Gera uma chave estritamente entre `antes` e `depois`.
 * `antes` nulo significa "antes da primeira"; `depois` nulo, "depois da última".
 */
export function gerarChaveEntre(antes: string | null, depois: string | null): string {
  if (antes !== null && !chaveOrdemValida(antes)) throw new Error(`Chave de ordem inválida: ${antes}`);
  if (depois !== null && !chaveOrdemValida(depois)) throw new Error(`Chave de ordem inválida: ${depois}`);
  if (antes !== null && depois !== null && compararOrdem(antes, depois) >= 0) {
    throw new Error(`Chaves fora de ordem: ${antes} não vem antes de ${depois}`);
  }
  return pontoMedio(antes ?? '', depois);
}

/** Gera `quantidade` chaves crescentes e espaçadas por igual, para a normalização única (O-2). */
export function gerarChavesEspacadas(quantidade: number): string[] {
  if (quantidade <= 0) return [];
  let largura = 1;
  while (BASE ** largura <= quantidade + 1) largura += 1;
  const total = BASE ** largura;
  const passo = Math.floor(total / (quantidade + 1));
  const chaves: string[] = [];
  for (let i = 1; i <= quantidade; i += 1) {
    let valor = passo * i;
    let texto = '';
    for (let d = 0; d < largura; d += 1) {
      texto = DIGITOS[valor % BASE] + texto;
      valor = Math.floor(valor / BASE);
    }
    chaves.push(texto.replace(/0+$/, ''));
  }
  return chaves;
}
