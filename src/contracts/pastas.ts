/**
 * Pasta é o LUGAR do laço (tag é o ASSUNTO). Cada laço fica em no máximo uma pasta,
 * ou em "Sem pasta" (pastaId null). Validação e normalização puras, sem I/O.
 */
import { semAcento } from './tagBase';

export interface Pasta {
  id: string;
  nome: string;
  /** Chave de ordem opcional; sem ela a lista segue o nome. */
  ordem?: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
}

export const TAMANHO_MAXIMO_NOME_PASTA = 40;

/** Filtro do mural: todas, só as sem pasta, ou uma pasta pelo id. */
export type FiltroPasta = { tipo: 'todas' } | { tipo: 'sem-pasta' } | { tipo: 'pasta'; id: string };

export const FILTRO_TODAS: FiltroPasta = { tipo: 'todas' };

/** Tira espaço das pontas, junta espaços repetidos e corta em 40 caracteres. Mantém caixa e acento para exibir. */
export function normalizarNomePasta(bruto: unknown): string {
  if (typeof bruto !== 'string') return '';
  return bruto.trim().replace(/\s+/g, ' ').slice(0, TAMANHO_MAXIMO_NOME_PASTA).trim();
}

/** Chave de comparação: sem acento e sem diferença de caixa. */
export function chaveNomePasta(nome: string): string {
  return semAcento(normalizarNomePasta(nome)).toLocaleLowerCase('pt-BR');
}

export function mesmoNomePasta(a: string, b: string): boolean {
  return chaveNomePasta(a) === chaveNomePasta(b);
}

export type ErroNomePasta = 'vazio' | 'longo' | 'repetido';

/**
 * Valida o nome contra as pastas vivas. `ignorarId` deixa renomear a própria pasta
 * (inclusive só mudando a caixa).
 */
export function validarNomePasta(
  bruto: unknown,
  existentes: ReadonlyArray<Pick<Pasta, 'id' | 'nome' | 'deletedAt'>>,
  ignorarId?: string,
): { ok: true; nome: string } | { ok: false; erro: ErroNomePasta } {
  if (typeof bruto === 'string' && bruto.trim().replace(/\s+/g, ' ').length > TAMANHO_MAXIMO_NOME_PASTA) {
    return { ok: false, erro: 'longo' };
  }
  const nome = normalizarNomePasta(bruto);
  if (!nome) return { ok: false, erro: 'vazio' };
  const repetido = existentes.some(
    (pasta) => !pasta.deletedAt && pasta.id !== ignorarId && mesmoNomePasta(pasta.nome, nome),
  );
  return repetido ? { ok: false, erro: 'repetido' } : { ok: true, nome };
}

export const MENSAGEM_ERRO_NOME_PASTA: Record<ErroNomePasta, string> = {
  vazio: 'Dê um nome para a pasta.',
  longo: `Use até ${TAMANHO_MAXIMO_NOME_PASTA} caracteres.`,
  repetido: 'Já existe uma pasta com esse nome.',
};

/** Pastas vivas em ordem de exibição: ordem manual primeiro, depois o nome sem acento. */
export function ordenarPastas<T extends Pick<Pasta, 'nome' | 'ordem' | 'deletedAt'>>(pastas: ReadonlyArray<T>): T[] {
  return pastas
    .filter((pasta) => !pasta.deletedAt)
    .slice()
    .sort((a, b) => {
      const oa = a.ordem ?? null;
      const ob = b.ordem ?? null;
      if (oa !== null && ob !== null && oa !== ob) return oa < ob ? -1 : 1;
      if (oa !== null && ob === null) return -1;
      if (oa === null && ob !== null) return 1;
      return chaveNomePasta(a.nome).localeCompare(chaveNomePasta(b.nome), 'pt-BR');
    });
}

/** Normaliza o pastaId vindo de qualquer fonte: string vazia ou ausente vira null. */
export function normalizarPastaId(valor: unknown): string | null {
  return typeof valor === 'string' && valor.trim() ? valor.trim() : null;
}

/**
 * Pasta de um laço criado no mural: quem está olhando uma pasta cria dentro dela.
 * Em Todas, em Sem pasta ou numa pasta que não existe mais, nasce sem pasta.
 */
export function pastaDoLacoNovo(filtro: FiltroPasta, idsVivos?: ReadonlySet<string>): string | null {
  if (filtro.tipo !== 'pasta') return null;
  return !idsVivos || idsVivos.has(filtro.id) ? filtro.id : null;
}

/** Aplica o filtro de pasta. Laço com pasta que não existe mais conta como "Sem pasta". */
export function lacoPassaFiltroPasta(
  laco: { pastaId?: string | null },
  filtro: FiltroPasta,
  idsVivos?: ReadonlySet<string>,
): boolean {
  if (filtro.tipo === 'todas') return true;
  const efetiva = laco.pastaId && (!idsVivos || idsVivos.has(laco.pastaId)) ? laco.pastaId : null;
  if (filtro.tipo === 'sem-pasta') return efetiva === null;
  return efetiva === filtro.id;
}

/** Rótulo do filtro para o cabeçalho e o seletor. */
export function rotuloFiltroPasta(filtro: FiltroPasta, pastas: ReadonlyArray<Pick<Pasta, 'id' | 'nome'>>): string {
  if (filtro.tipo === 'todas') return 'Todos os laços';
  if (filtro.tipo === 'sem-pasta') return 'Sem pasta';
  return pastas.find((pasta) => pasta.id === filtro.id)?.nome ?? 'Todos os laços';
}

/** Aplica o filtro de pasta a uma lista; "Todas" devolve a própria lista. */
export function filtrarPorPasta<T extends { pastaId?: string | null }>(
  lacos: T[],
  filtro: FiltroPasta,
  idsVivos?: ReadonlySet<string>,
): T[] {
  if (filtro.tipo === 'todas') return lacos;
  return lacos.filter((laco) => lacoPassaFiltroPasta(laco, filtro, idsVivos));
}

/** Valor do alvo "Sem pasta" na lateral, durante o arrasto de um laço. */
export const ALVO_SEM_PASTA = 'sem-pasta';

export type ResultadoSoltura =
  | { acao: 'mover-pasta'; pastaId: string | null }
  | { acao: 'reordenar' }
  | { acao: 'nada' };

/**
 * O que acontece ao soltar um laço arrastado no PC. Sobre uma pasta da lateral, move de pasta
 * (soltar na pasta em que ele já está não faz nada); fora dela, reordena quando a ordem é manual.
 */
export function decidirSoltura(
  alvoPasta: string | null | undefined,
  pastaAtual: string | null | undefined,
  podeReordenar: boolean,
): ResultadoSoltura {
  if (alvoPasta) {
    const pastaId = alvoPasta === ALVO_SEM_PASTA ? null : alvoPasta;
    return pastaId === normalizarPastaId(pastaAtual) ? { acao: 'nada' } : { acao: 'mover-pasta', pastaId };
  }
  return podeReordenar ? { acao: 'reordenar' } : { acao: 'nada' };
}
