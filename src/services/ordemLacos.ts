import type { Laco } from '../contracts/laco';
import { compararOrdem, gerarChaveEntre, gerarChavesEspacadas } from '../contracts/ordem';

/**
 * Modo de ordenação do mural (decisão O-5). O-9: Desfeitos, Entrada e agendados seguem a ordem
 * própria (conclusão, chegada, próxima data), exceto em "Data de criação", que vale para todas as
 * visões e pastas. O id `recentes` fica para não quebrar a preferência salva.
 */
export type ModoOrdem = 'manual' | 'recentes' | 'data';

export const OPCOES_MODO_ORDEM: ReadonlyArray<{ id: ModoOrdem; rotulo: string }> = [
  { id: 'manual', rotulo: 'Minha ordem' },
  { id: 'recentes', rotulo: 'Data de criação' },
  { id: 'data', rotulo: 'Data de vencimento' },
];

/**
 * Ordem manual dentro de um mesmo grupo (fixados ou outros). Laço sem chave (legado, MCP antigo,
 * outra máquina) vem primeiro, do mais novo para o mais antigo, que é onde ele aparecia antes e
 * onde a normalização vai gravar a chave dele.
 */
export function compararOrdemManual(a: Laco, b: Laco): number {
  if (a.ordem === null && b.ordem === null) return b.updatedAt.localeCompare(a.updatedAt);
  if (a.ordem === null) return -1;
  if (b.ordem === null) return 1;
  return compararOrdem(a.ordem, b.ordem) || a.id.localeCompare(b.id);
}

export function compararPorModo(a: Laco, b: Laco, modo: ModoOrdem): number {
  if (modo === 'recentes') return b.createdAt.localeCompare(a.createdAt);
  if (modo === 'data') {
    if (a.lembrarEm && b.lembrarEm) {
      return a.lembrarEm.localeCompare(b.lembrarEm) || compararOrdemManual(a, b);
    }
    if (a.lembrarEm) return -1;
    if (b.lembrarEm) return 1;
  }
  return compararOrdemManual(a, b);
}

function ativosDoGrupo(lacos: Laco[], fixado: boolean, ignorarId?: string): Laco[] {
  return lacos
    .filter((l) => l.deletedAt === null && l.estado === 'ativo' && l.fixado === fixado && l.id !== ignorarId)
    .sort(compararOrdemManual);
}

/** Chave para o topo do grupo: cartão novo (O-3) e cartão que acabou de ser fixado ou desafixado. */
export function chaveTopoDoGrupo(lacos: Laco[], fixado: boolean, ignorarId?: string): string {
  const primeiraComChave = ativosDoGrupo(lacos, fixado, ignorarId).find((l) => l.ordem !== null);
  return gerarChaveEntre(null, primeiraComChave?.ordem ?? null);
}

/**
 * Normalização única (O-2): devolve a chave de cada laço ativo ainda sem ordem, preservando a
 * ordem que o usuário já via. Lista vazia quando não há nada a gravar.
 */
export function planejarNormalizacaoOrdem(lacos: Laco[]): Array<{ id: string; ordem: string }> {
  const plano: Array<{ id: string; ordem: string }> = [];
  for (const fixado of [true, false]) {
    const grupo = ativosDoGrupo(lacos, fixado);
    const semChave = grupo.filter((l) => l.ordem === null);
    if (semChave.length === 0) continue;
    const primeiraChave = grupo.find((l) => l.ordem !== null)?.ordem ?? null;
    if (primeiraChave === null) {
      const chaves = gerarChavesEspacadas(semChave.length);
      semChave.forEach((l, i) => plano.push({ id: l.id, ordem: chaves[i] }));
      continue;
    }
    // Os sem chave ficam acima do primeiro com chave, na mesma sequência.
    let depois: string = primeiraChave;
    const chaves: string[] = [];
    for (let i = semChave.length - 1; i >= 0; i -= 1) {
      depois = gerarChaveEntre(null, depois);
      chaves[i] = depois;
    }
    semChave.forEach((l, i) => plano.push({ id: l.id, ordem: chaves[i] }));
  }
  return plano;
}

export interface MovimentoOrdem {
  id: string;
  ordem: string;
  fixado: boolean;
}

/**
 * Move `id` para a posição `indice` do grupo de destino (fixados ou outros), contada sem o próprio
 * cartão. Cruzar de grupo fixa ou desafixa (O-7). Devolve null quando a posição não muda.
 */
export function calcularMovimento(
  lacos: Laco[],
  id: string,
  destinoFixado: boolean,
  indice: number,
): MovimentoOrdem | null {
  const laco = lacos.find((l) => l.id === id);
  if (!laco) return null;
  const grupo = ativosDoGrupo(lacos, destinoFixado, id);
  const posicao = Math.max(0, Math.min(indice, grupo.length));
  if (laco.fixado === destinoFixado) {
    const atual = ativosDoGrupo(lacos, destinoFixado).findIndex((l) => l.id === id);
    if (atual === posicao) return null;
  }
  const antes = grupo[posicao - 1]?.ordem ?? null;
  const depois = grupo[posicao]?.ordem ?? null;
  const ordem =
    antes !== null && depois !== null && compararOrdem(antes, depois) >= 0
      ? gerarChaveEntre(antes, null)
      : gerarChaveEntre(antes, depois);
  return { id, ordem, fixado: destinoFixado };
}

/**
 * Alt+setas (O-8): sobe ou desce uma posição na sequência fixados seguidos de outros. Subir do
 * primeiro de Outros fixa no fim dos Fixados; descer do último fixado desafixa no topo de Outros.
 */
export function calcularMovimentoUmaPosicao(
  lacos: Laco[],
  id: string,
  direcao: -1 | 1,
): (MovimentoOrdem & { posicao: number; total: number }) | null {
  const fixados = ativosDoGrupo(lacos, true);
  const outros = ativosDoGrupo(lacos, false);
  const sequencia = [...fixados, ...outros];
  const atual = sequencia.findIndex((l) => l.id === id);
  if (atual < 0) return null;
  const alvo = atual + direcao;
  if (alvo < 0 || alvo >= sequencia.length) return null;
  const laco = sequencia[atual];
  let destinoFixado = laco.fixado;
  let indice: number;
  // Cruzar a fronteira muda o grupo, mas o cartão continua no mesmo lugar da sequência.
  let posicaoFinal = alvo;
  if (laco.fixado && direcao === 1 && atual === fixados.length - 1) {
    destinoFixado = false;
    indice = 0;
    posicaoFinal = atual;
  } else if (!laco.fixado && direcao === -1 && atual === fixados.length) {
    destinoFixado = true;
    indice = fixados.length;
    posicaoFinal = atual;
  } else {
    const grupo = laco.fixado ? fixados : outros;
    indice = grupo.findIndex((l) => l.id === id) + direcao;
  }
  const movimento = calcularMovimento(lacos, id, destinoFixado, indice);
  if (!movimento) return null;
  return { ...movimento, posicao: posicaoFinal + 1, total: sequencia.length };
}
