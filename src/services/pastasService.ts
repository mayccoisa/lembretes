/**
 * Única porta das pastas: escolhe o SQLite do PC (Tauri) ou o armazenamento do navegador,
 * como o lacosService faz. Na web as pastas moram na conta (pastasContaService), carregada
 * sob demanda para não puxar o Firebase para o boot.
 */
import { MENSAGEM_ERRO_NOME_PASTA, ordenarPastas, validarNomePasta, type Pasta } from '../contracts/pastas';
// O armazém do navegador só serve fora do app do PC: carrega sob demanda, fora do boot do mural.
const carregarLocal = () => import('./localStoreFallback');
import { avisarOutrasAbas } from './lacosService';
import { emWeb } from './plataforma';
import {
  emAmbienteTauri,
  tauriApagarPasta,
  tauriCriarPasta,
  tauriListarPastas,
  tauriRenomearPasta,
} from './tauriBridge';

export const MENSAGEM_CONTA_FECHADA = 'A conta não está aberta neste aparelho.';

function naConta(): boolean {
  return emWeb() && !emAmbienteTauri();
}

/** Na web, só com a conta aberta: sem ela não há onde guardar a pasta. */
async function contaAberta() {
  const conta = await import('./pastasContaService');
  if (!conta.pastasContaAtiva()) throw new Error(MENSAGEM_CONTA_FECHADA);
  return conta;
}

export async function listarPastas(): Promise<Pasta[]> {
  if (emAmbienteTauri()) return ordenarPastas(await tauriListarPastas());
  if (naConta()) {
    const conta = await import('./pastasContaService');
    return conta.pastasContaAtiva() ? conta.listarPastasConta() : [];
  }
  return (await carregarLocal()).fallbackListarPastas();
}

/** Valida antes de ir ao banco para a mensagem ser a mesma nas duas fontes. */
async function validarContraExistentes(nome: string, ignorarId?: string): Promise<string> {
  const resultado = validarNomePasta(nome, await listarPastas(), ignorarId);
  if (!resultado.ok) throw new Error(MENSAGEM_ERRO_NOME_PASTA[resultado.erro]);
  return resultado.nome;
}

export async function criarPasta(nome: string): Promise<Pasta> {
  const valido = await validarContraExistentes(nome);
  const criada = naConta() ? (await contaAberta()).criarPastaConta(valido) : emAmbienteTauri() ? await tauriCriarPasta(valido) : (await carregarLocal()).fallbackCriarPasta(valido);
  avisarOutrasAbas();
  return criada;
}

export async function renomearPasta(id: string, nome: string): Promise<Pasta> {
  const valido = await validarContraExistentes(nome, id);
  const renomeada = naConta() ? (await contaAberta()).renomearPastaConta(id, valido) : emAmbienteTauri() ? await tauriRenomearPasta(id, valido) : (await carregarLocal()).fallbackRenomearPasta(id, valido);
  avisarOutrasAbas();
  return renomeada;
}

/** Apaga a pasta; os laços dela voltam para Sem pasta e nenhum laço é apagado. */
export async function apagarPasta(id: string): Promise<void> {
  if (naConta()) await (await contaAberta()).apagarPastaConta(id);
  else if (emAmbienteTauri()) await tauriApagarPasta(id);
  else (await carregarLocal()).fallbackApagarPasta(id);
  avisarOutrasAbas();
}
