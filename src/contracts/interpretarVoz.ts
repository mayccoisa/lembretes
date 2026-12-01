/**
 * Interpretacao local e pura da fala transcrita (Fatia 5, decisoes A-9 e A-10).
 *
 * Recebe o texto que o whisper devolveu e separa o que foi entendido (data e hora,
 * tags e itens de lista) do texto que sobra para o laco. Cada achado guarda o trecho
 * original para que a interface mostre um chip com desfazer.
 *
 * Regras de desambiguacao:
 * 1. "hoje" sozinho nao vira lembrete ("hoje eu fui ao mercado"). So vale com hora
 *    ("hoje às 15h", "hoje 15:30") ou periodo ("hoje à noite").
 * 2. Dia da semana sozinho so vale com artigo ou "próxima" ("na sexta", "próxima segunda")
 *    ou com hora logo depois ("segunda às 10"). "sexta série" nao vira data.
 * 3. Hora por "às" exige o acento no texto ("às 9") ou marca explicita (h, :mm, "horas",
 *    "da tarde"), porque "as 3 camisas" e artigo. Hora solta sem "às" exige h ou dois pontos.
 * 4. Hora de 1 a 5 sem periodo e sem zero a esquerda e tarde: "às 3" vira 15h.
 * 5. Data sem hora vale 9h. Periodo sozinho: manha 9h, tarde 14h, noite 19h.
 * 6. Nada fica no passado: hoje ou hora que ja passou vai para amanha, dia da semana vai
 *    para a proxima ocorrencia, "dia 5" vai para o proximo mes que tem dia 5.
 * 7. So a primeira data reconhecida vale; as outras ficam no texto.
 * 8. Lista sem dois pontos exige virgula ou ponto e virgula ("fazer a lista do mercado"
 *    nao vira lista).
 */

export interface AchadoData {
  tipo: 'data';
  trecho: string;
  lembrarEm: string;
}

export interface AchadoTag {
  tipo: 'tag';
  trecho: string;
  tag: string;
}

export interface AchadoLista {
  tipo: 'lista';
  trecho: string;
  itens: string[];
}

export type AchadoFala = AchadoData | AchadoTag | AchadoLista;

export interface InterpretacaoFala {
  /** Texto sem os trechos reconhecidos. */
  texto: string;
  lembrarEm: string | null;
  tags: string[];
  itens: string[];
  achados: AchadoFala[];
}

import { mesmaTag, normalizarTag, semAcento, TAMANHO_MAXIMO_TAG } from './tagBase';

export { mesmaTag, normalizarTag, semAcento, TAMANHO_MAXIMO_TAG };

/* ---------- texto normalizado com o mesmo tamanho do original ---------- */

function normalizarAlinhado(texto: string): string {
  let saida = '';
  for (const c of texto) {
    let n = semAcento(c).toLowerCase();
    if (n.length !== c.length) n = c.toLowerCase().length === c.length ? c.toLowerCase() : c;
    saida += n;
  }
  return saida;
}

/* ---------- numeros e vocabulario ---------- */

const EXTENSO: Record<string, number> = {
  um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7,
  oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, quinze: 15, vinte: 20, trinta: 30,
  quarenta: 40, cinquenta: 50,
};
const EXT_HORA = 'uma|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|onze|doze';
const EXT_NUM = Object.keys(EXTENSO).join('|');
const MESES = [
  'janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];
const SEMANA: Record<string, number> = {
  domingo: 0, segunda: 1, terca: 2, quarta: 3, quinta: 4, sexta: 5, sabado: 6,
};
const PERIODO_HORA: Record<string, number> = { manha: 9, tarde: 14, noite: 19 };

const MINUTOS = `e\\s+(?:meia|\\d{1,2}|${EXT_NUM})`;
const SUFIXO_PERIODO = '(?:\\s+(?:da|de)\\s+(?:manha|tarde|noite|madrugada))';
const HORA_COM_AS =
  `(?:as\\s+(?:\\d{1,2}(?:[:h]\\d{2})?(?:\\s*(?:h|hs|horas?)\\b)?|(?:${EXT_HORA})(?:\\s+horas?)?)|a\\s+uma(?:\\s+hora)?)` +
  `(?:\\s+${MINUTOS})?${SUFIXO_PERIODO}?`;
const HORA_SOLTA = `\\d{1,2}(?::\\d{2}|h(?:\\d{2})?)(?![\\p{L}\\d])${SUFIXO_PERIODO}?`;
const MEIO = '(?:(?:ao|a)\\s+)?(?:meio[- ]dia|meia[- ]noite)(?:\\s+e\\s+meia)?';
const HORA = `(?:${HORA_COM_AS}|${MEIO}|${HORA_SOLTA})`;
const PERIODO = '(?:de|pela|a|na)\\s+(?:manha|tarde|noite)';
const DIA_SEMANA =
  '(?:(?:na|no|nesta|neste|esta|este|proxima|proximo|na\\s+proxima|no\\s+proximo)\\s+)?' +
  '(?:segunda|terca|quarta|quinta|sexta|sabado|domingo)(?:[- ]feira)?';
const DIA_MES = `dia\\s+\\d{1,2}(?:\\s+de\\s+(?:${MESES.join('|')}))?`;
const DIA = `(?:depois\\s+de\\s+amanha|amanha|hoje|${DIA_SEMANA}|${DIA_MES})`;
const SEP = '\\s*,?\\s*';
const FIM = '(?![\\p{L}\\d])';
const INICIO = '(?<![\\p{L}\\d])';

const RE_DIA_HORA = new RegExp(`${INICIO}(${DIA})${SEP}(${HORA}|${PERIODO})${FIM}`, 'gu');
const RE_HORA_DIA = new RegExp(`${INICIO}(${HORA})\\s+(?:de\\s+)?(${DIA})${FIM}`, 'gu');
const RE_DAQUI = new RegExp(
  `${INICIO}daqui\\s+a\\s+(\\d+|meia|${EXT_NUM})\\s+(minutos?|min|horas?|dias?|semanas?)${FIM}`,
  'gu',
);
const RE_DIA = new RegExp(`${INICIO}(${DIA})${FIM}`, 'gu');
const RE_HORA = new RegExp(`${INICIO}(${HORA})${FIM}`, 'gu');
const RE_PERIODO = new RegExp(`${INICIO}(${PERIODO})${FIM}`, 'gu');

/* ---------- interpretacao de hora e dia ---------- */

interface Hora {
  h: number;
  min: number;
}

function numero(valor: string): number | null {
  if (/^\d+$/.test(valor)) return Number(valor);
  return EXTENSO[valor] ?? null;
}

/** `original` e o trecho com acento, usado para exigir "às" (regra 3). */
function lerHora(frag: string, original: string): Hora | null {
  const periodo = frag.match(/(?:da|de)\s+(manha|tarde|noite|madrugada)$/)?.[1] ?? null;
  let h: number;
  let min = 0;
  let explicita = periodo !== null;
  if (/meio[- ]dia/.test(frag)) {
    h = 12;
    explicita = true;
  } else if (/meia[- ]noite/.test(frag)) {
    h = 0;
    explicita = true;
  } else {
    const dig = frag.match(/(\d{1,2})(?:([:h])(\d{2}))?/);
    const ext = frag.match(new RegExp(`(?:as|a)\\s+(${EXT_HORA})`));
    if (dig) {
      h = Number(dig[1]);
      if (dig[3]) min = Number(dig[3]);
      if (dig[2] || /\d\s*(?:h|hs|horas?)\b/.test(frag)) explicita = true;
      if (dig[1].startsWith('0')) explicita = true;
    } else if (ext) {
      h = EXTENSO[ext[1]];
      if (/horas?/.test(frag)) explicita = true;
    } else {
      return null;
    }
    if (/^(?:as|a)\s/.test(frag) && !explicita && !/^à/i.test(original.trim())) return null;
  }
  const mm = frag.match(new RegExp(`e\\s+(meia|\\d{1,2}|${EXT_NUM})(?:\\s|$)`));
  if (mm) min = mm[1] === 'meia' ? 30 : numero(mm[1]) ?? min;
  if (periodo === 'tarde' || periodo === 'noite') {
    if (h < 12) h += 12;
  } else if (periodo === null && h >= 1 && h <= 5 && !/(?:^|\s)0\d/.test(frag) && !/meia[- ]noite/.test(frag)) {
    h += 12;
  }
  if (h > 23 || min > 59) return null;
  return { h, min };
}

function lerPeriodo(frag: string): Hora | null {
  const p = frag.match(/(manha|tarde|noite)$/)?.[1];
  return p ? { h: PERIODO_HORA[p], min: 0 } : null;
}

function em(base: Date, diasAMais: number, hora: Hora): Date {
  return new Date(base.getFullYear(), base.getMonth(), base.getDate() + diasAMais, hora.h, hora.min, 0, 0);
}

const NOVE: Hora = { h: 9, min: 0 };

/** Devolve a data do dia falado ou null quando a regra 1 ou 2 recusa. */
function resolverDia(frag: string, hora: Hora | null, ref: Date): Date | null {
  const alvo = hora ?? NOVE;
  if (/^depois\s+de\s+amanha$/.test(frag)) return em(ref, 2, alvo);
  if (frag === 'amanha') return em(ref, 1, alvo);
  if (frag === 'hoje') {
    if (!hora) return null;
    const d = em(ref, 0, hora);
    return d.getTime() > ref.getTime() ? d : em(ref, 1, hora);
  }
  const semana = frag.match(/(segunda|terca|quarta|quinta|sexta|sabado|domingo)/);
  if (semana) {
    const temPrefixo = /^(?:na|no|nesta|neste|esta|este|proxima|proximo)\s/.test(frag);
    if (!temPrefixo && !hora) return null;
    const diff = (SEMANA[semana[1]] - ref.getDay() + 7) % 7;
    const d = em(ref, diff, alvo);
    return d.getTime() > ref.getTime() ? d : em(ref, diff + 7, alvo);
  }
  const dia = frag.match(/^dia\s+(\d{1,2})(?:\s+de\s+(\p{L}+))?$/u);
  if (dia) {
    const n = Number(dia[1]);
    if (n < 1 || n > 31) return null;
    const mes = dia[2] ? MESES.indexOf(dia[2]) : -1;
    for (let passo = 0; passo < 24; passo++) {
      const ano = ref.getFullYear() + (mes >= 0 ? passo : Math.floor((ref.getMonth() + passo) / 12));
      const m = mes >= 0 ? mes : (ref.getMonth() + passo) % 12;
      const d = new Date(ano, m, n, alvo.h, alvo.min, 0, 0);
      if (d.getMonth() !== m) continue;
      if (d.getTime() > ref.getTime()) return d;
    }
  }
  return null;
}

function proximaHora(hora: Hora, ref: Date): Date {
  const d = em(ref, 0, hora);
  return d.getTime() > ref.getTime() ? d : em(ref, 1, hora);
}

interface Encontro {
  inicio: number;
  fim: number;
  data: Date;
}

function* casamentos(re: RegExp, texto: string): Generator<RegExpExecArray> {
  re.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(texto)) !== null) {
    yield m;
    if (m[0].length === 0) re.lastIndex++;
  }
}

function acharData(norm: string, original: string, ref: Date): Encontro | null {
  const trechoOriginal = (m: RegExpExecArray, grupo: string): string => {
    const pos = m.index + m[0].indexOf(grupo);
    return original.slice(pos, pos + grupo.length);
  };
  const horaOuPeriodo = (m: RegExpExecArray, frag: string): Hora | null =>
    new RegExp(`^${PERIODO}$`).test(frag) ? lerPeriodo(frag) : lerHora(frag, trechoOriginal(m, frag));
  const fim = (m: RegExpExecArray) => m.index + m[0].length;

  for (const m of casamentos(RE_DIA_HORA, norm)) {
    const hora = horaOuPeriodo(m, m[2]);
    if (!hora) continue;
    const data = resolverDia(m[1], hora, ref);
    if (data) return { inicio: m.index, fim: fim(m), data };
  }
  for (const m of casamentos(RE_HORA_DIA, norm)) {
    const hora = lerHora(m[1], trechoOriginal(m, m[1]));
    if (!hora) continue;
    const data = resolverDia(m[2], hora, ref);
    if (data) return { inicio: m.index, fim: fim(m), data };
  }
  for (const m of casamentos(RE_DAQUI, norm)) {
    const n = m[1] === 'meia' ? 0.5 : numero(m[1]);
    if (n === null || n <= 0) continue;
    const unidade = m[2];
    let data: Date;
    if (/^min/.test(unidade)) data = new Date(ref.getTime() + n * 60_000);
    else if (/^hora/.test(unidade)) data = new Date(ref.getTime() + n * 3_600_000);
    else data = em(ref, Math.round(n * (/^semana/.test(unidade) ? 7 : 1)), NOVE);
    return { inicio: m.index, fim: fim(m), data };
  }
  for (const m of casamentos(RE_DIA, norm)) {
    const data = resolverDia(m[1], null, ref);
    if (data) return { inicio: m.index, fim: fim(m), data };
  }
  for (const m of casamentos(RE_HORA, norm)) {
    const hora = lerHora(m[1], trechoOriginal(m, m[1]));
    if (hora) return { inicio: m.index, fim: fim(m), data: proximaHora(hora, ref) };
  }
  for (const m of casamentos(RE_PERIODO, norm)) {
    const hora = lerPeriodo(m[1]);
    if (hora) return { inicio: m.index, fim: fim(m), data: proximaHora(hora, ref) };
  }
  return null;
}

/* ---------- tags e lista ---------- */

const PALAVRA_VAZIA = new Set(['a', 'o', 'as', 'os', 'de', 'da', 'do', 'das', 'dos', 'e', 'um', 'uma', 'que', 'no', 'na', 'em', 'para', 'pra']);
const RE_TAG_FALADA = /(?<![\p{L}\d])(?:hashtag|tag)\s+([\p{L}\p{N}_-]+)/gu;
const RE_TAG_CERQUILHA = /(?<![\p{L}\d#])#([\p{L}\p{N}_-]+)/gu;
const RE_LISTA = /(?<![\p{L}\d])lista(?:\s+de\s+\p{L}+(?=\s*:))?\s*(:)?\s*([^\n.!?]+)/u;

function separarItens(corpo: string): string[] {
  const partes = corpo.split(/[,;]/);
  const ultima = partes.pop() ?? '';
  partes.push(...ultima.split(/\s+e\s+/));
  return partes
    .map((p) => p.trim().replace(/^[\s.!?:]+|[\s.!?:]+$/g, '').trim())
    .filter((p) => p.length > 0);
}

/* ---------- montagem ---------- */

function apagar(texto: string, inicio: number, fim: number): string {
  return texto.slice(0, inicio) + ' '.repeat(fim - inicio) + texto.slice(fim);
}

function limpar(texto: string, maiuscula: boolean): string {
  let t = texto
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/([,;:])(?:\s*[,;:])+/g, '$1')
    .replace(/[,;:]\s*([.!?])/g, '$1')
    .replace(/^[\s,;:.]+/, '')
    .replace(/[\s,;:]+$/, '')
    .trim();
  if (/^[.!?]+$/.test(t)) t = '';
  if (maiuscula && t.length > 0) t = t[0].toLocaleUpperCase('pt-BR') + t.slice(1);
  return t;
}

export function interpretarFala(texto: string, referencia: Date): InterpretacaoFala {
  let original = texto;
  let norm = normalizarAlinhado(texto);
  const achados: AchadoFala[] = [];
  const tags: string[] = [];
  let itens: string[] = [];
  let lembrarEm: string | null = null;

  const data = acharData(norm, original, referencia);
  if (data) {
    lembrarEm = data.data.toISOString();
    achados.push({ tipo: 'data', trecho: original.slice(data.inicio, data.fim).trim(), lembrarEm });
    original = apagar(original, data.inicio, data.fim);
    norm = apagar(norm, data.inicio, data.fim);
  }

  for (const re of [RE_TAG_FALADA, RE_TAG_CERQUILHA]) {
    const encontrados = [...casamentos(re, norm)];
    for (const m of encontrados) {
      const palavra = original.slice(m.index + m[0].length - m[1].length, m.index + m[0].length);
      if (re === RE_TAG_FALADA && PALAVRA_VAZIA.has(m[1])) continue;
      const tag = normalizarTag(palavra);
      if (!tag) continue;
      const trecho = original.slice(m.index, m.index + m[0].length);
      achados.push({ tipo: 'tag', trecho, tag });
      if (!tags.some((t) => mesmaTag(t, tag))) tags.push(tag);
      original = apagar(original, m.index, m.index + m[0].length);
      norm = apagar(norm, m.index, m.index + m[0].length);
    }
  }

  const lista = RE_LISTA.exec(norm);
  if (lista) {
    const comDoisPontos = lista[1] === ':';
    const inicioCorpo = lista.index + lista[0].length - lista[2].length;
    const corpo = original.slice(inicioCorpo, lista.index + lista[0].length);
    if (comDoisPontos || /[,;]/.test(corpo)) {
      const separados = separarItens(corpo);
      if (separados.length > 0) {
        itens = separados;
        const fim = lista.index + lista[0].length;
        achados.push({ tipo: 'lista', trecho: original.slice(lista.index, fim).replace(/\s+/g, ' ').trim(), itens });
        original = apagar(original, lista.index, fim);
      }
    }
  }

  const maiuscula = /^\s*\p{Lu}/u.test(texto);
  return { texto: limpar(original, maiuscula), lembrarEm, tags, itens, achados };
}
