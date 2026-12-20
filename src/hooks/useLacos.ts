import {
  calcularMovimento,
  calcularMovimentoUmaPosicao,
  chaveTopoDoGrupo,
  planejarNormalizacaoOrdem,
  type ModoOrdem,
} from '../services/ordemLacos';
import { useSyncExternalStore } from 'react';
import { lacoVenceHoje, type AtualizarLacoInput, type Laco, type NovoLacoInput } from '../contracts/laco';
import { contarLacosDaPasta } from '../contracts/lugares';
import { FILTRO_TODAS, filtrarPorPasta, type FiltroPasta } from '../contracts/pastas';
import {
  filtrarPorTag,
  planejarRemocaoTag,
  planejarRenomeTag,
  tagsEmUso as listarTagsEmUso,
  temTag,
  type MudancaTags,
} from '../contracts/tags';
import {
  acoesJanela,
  assinarSincronizacaoExterna,
  atualizarLaco,
  criarLaco,
  desfazerLaco,
  dispararResumoDiarioSeNecessario,
  excluirLaco,
  filtrarPorBusca,
  lacoEstaVencido,
  lerArquivoImagem,
  limparRascunhoCompositor,
  listarAgendadosRecorrentes,
  listarLacos,
  listarVencendoHoje,
  ordenarLacos,
  reamarrarLaco,
  recuperarRascunhoInterrompido,
  salvarRascunhoCompositor,
  verificarNotificacoesPendentes,
} from '../services/lacosService';

/**
 * Cache explicito com staleTime declarado (regra T-02).
 * Nenhuma tela busca dados com useEffect + setState.
 */
const STALE_TIME_MS = 30_000;

interface EstadoCacheLacos {
  lacos: Laco[];
  carregado: boolean;
  atualizadoEmMs: number;
  ultimoDesfeito: Laco | null;
  gatilhoFocoNovo: number;
}

let cache: EstadoCacheLacos = {
  lacos: [],
  carregado: false,
  atualizadoEmMs: 0,
  ultimoDesfeito: null,
  gatilhoFocoNovo: 0,
};

const ouvintes = new Set<() => void>();
let sincronizacaoIniciada = false;
let timerRelogio: ReturnType<typeof setInterval> | null = null;
let timerToast: ReturnType<typeof setTimeout> | null = null;

function emitir(): void {
  for (const fn of ouvintes) fn();
}

/** Esperas entre tentativas de leitura: cobre a janela em que o shell nativo ainda esta subindo. */
const ESPERAS_NOVA_TENTATIVA_MS = [150, 400, 1000, 2500];

/**
 * Le os lacos tentando de novo quando a leitura falha. Sem isso, uma falha passageira na abertura
 * (comando chegando antes do banco estar pronto) deixava o mural vazio ate a proxima abertura.
 */
async function listarLacosComNovaTentativa(): Promise<Laco[]> {
  for (let tentativa = 0; ; tentativa++) {
    try {
      return await listarLacos();
    } catch (erro) {
      const espera = ESPERAS_NOVA_TENTATIVA_MS[tentativa];
      if (espera === undefined) throw erro;
      await new Promise((resolver) => setTimeout(resolver, espera));
    }
  }
}

let normalizandoOrdem = false;

/** Normalização única da ordem manual (O-2): grava chave só nos laços ativos que ainda não têm. */
async function normalizarOrdemSeNecessario(lista: Laco[]): Promise<Laco[]> {
  if (normalizandoOrdem) return lista;
  const plano = planejarNormalizacaoOrdem(lista);
  if (plano.length === 0) return lista;
  normalizandoOrdem = true;
  try {
    for (const item of plano) {
      await atualizarLaco({ id: item.id, ordem: item.ordem });
    }
    return await listarLacos();
  } catch {
    return lista;
  } finally {
    normalizandoOrdem = false;
  }
}

export async function recarregarCacheLacos(forcar = false): Promise<void> {
  const agora = Date.now();
  if (!forcar && cache.carregado && agora - cache.atualizadoEmMs < STALE_TIME_MS) {
    return;
  }
  let lista = await listarLacosComNovaTentativa();
  lista = await normalizarOrdemSeNecessario(lista);
  cache = {
    ...cache,
    lacos: lista,
    carregado: true,
    atualizadoEmMs: agora,
  };
  emitir();

  // Notificação é efeito colateral da leitura: falhar nela não invalida a lista já publicada.
  try {
    await dispararResumoDiarioSeNecessario(lista, false);
    const notificou = await verificarNotificacoesPendentes(lista);
    if (notificou) {
      const atualizados = await listarLacos();
      cache = { ...cache, lacos: atualizados, atualizadoEmMs: Date.now() };
      emitir();
    }
  } catch (erro) {
    console.warn('Falha ao notificar os laços do dia', erro);
  }
}

function garantirAssinaturasGlobais(): void {
  if (sincronizacaoIniciada) return;
  sincronizacaoIniciada = true;

  void recuperarRascunhoInterrompido().finally(() => {
    void recarregarCacheLacos(true);
  });

  assinarSincronizacaoExterna(() => {
    void recarregarCacheLacos(true);
  });

  void acoesJanela.assinarFocoNovoLaco(() => {
    cache = { ...cache, gatilhoFocoNovo: cache.gatilhoFocoNovo + 1 };
    emitir();
  });

  if (typeof window !== 'undefined' && !timerRelogio) {
    timerRelogio = setInterval(() => {
      emitir();
      void verificarNotificacoesPendentes(cache.lacos).then((notificou) => {
        if (notificou) void recarregarCacheLacos(true);
      });
    }, 20_000);
  }
}

function assinar(ouvinte: () => void): () => void {
  garantirAssinaturasGlobais();
  ouvintes.add(ouvinte);
  return () => {
    ouvintes.delete(ouvinte);
  };
}

function obterSnapshot(): EstadoCacheLacos {
  return cache;
}

/** Leitura direta do cache, para teste e diagnostico; as telas usam useLacos. */
export function lerEstadoCacheLacos(): EstadoCacheLacos {
  return cache;
}

export function useLacos(
  busca = '',
  somenteHoje = false,
  modoOrdem: ModoOrdem = 'manual',
  tagAtiva: string | null = null,
  filtroPasta: FiltroPasta = FILTRO_TODAS,
  idsPastasVivas?: ReadonlySet<string>
) {
  const estado = useSyncExternalStore(assinar, obterSnapshot, obterSnapshot);

  const agoraMs = Date.now();
  const baseFiltrada = filtrarPorPasta(
    filtrarPorTag(filtrarPorBusca(estado.lacos, busca), tagAtiva),
    filtroPasta,
    idsPastasVivas
  );
  const tagsEmUso = listarTagsEmUso(estado.lacos);
  // Hoje (LI-5): o que vence hoje mais os atrasados ainda amarrados.
  const ehDeHoje = (l: Laco) => lacoVenceHoje(l) || lacoEstaVencido(l, agoraMs);
  // lacoVenceHoje aceita tudo até o fim do dia; atrasado é o que venceu antes de hoje começar.
  const inicioDeHojeMs = new Date(agoraMs).setHours(0, 0, 0, 0);
  const estaAtrasado = (l: Laco) =>
    lacoEstaVencido(l, agoraMs) && l.lembrarEm !== null && new Date(l.lembrarEm).getTime() < inicioDeHojeMs;
  const posFiltroHoje = somenteHoje ? baseFiltrada.filter(ehDeHoje) : baseFiltrada;

  const ativos = ordenarLacos(posFiltroHoje, 'ativo', agoraMs, modoOrdem);
  const ativosFixados = ativos.filter((l) => l.fixado);
  const ativosOutros = ativos.filter((l) => !l.fixado);
  const agendados = listarAgendadosRecorrentes(baseFiltrada, agoraMs, modoOrdem);
  const desfeitos = ordenarLacos(baseFiltrada, 'desfeito', agoraMs, modoOrdem);
  // Entrada: capturas do celular esperando triagem; fora de notificação, resumo e widget.
  const entrada = ordenarLacos(baseFiltrada, 'entrada', agoraMs, modoOrdem);
  const totalEntrada = ordenarLacos(estado.lacos, 'entrada', agoraMs).length;

  const todosAtivosVisiveis = ordenarLacos(estado.lacos, 'ativo', agoraMs);
  const todosAgendados = listarAgendadosRecorrentes(estado.lacos, agoraMs);
  const todosDesfeitos = ordenarLacos(estado.lacos, 'desfeito', agoraMs);
  const vencendoHoje = listarVencendoHoje(estado.lacos);
  const quantidadeVencidos = todosAtivosVisiveis.filter((l) => lacoEstaVencido(l, agoraMs)).length;
  // Insignia da bolinha: lacos de hoje somados aos vencidos de dias anteriores, sem contar duas vezes
  const idsPendentesAgora = new Set(vencendoHoje.map((l) => l.id));
  for (const l of todosAtivosVisiveis) {
    if (lacoEstaVencido(l, agoraMs)) idsPendentesAgora.add(l.id);
  }

  const criar = async (input: NovoLacoInput, somAtivo: boolean) => {
    limparRascunhoCompositor();
    const ordem = input.ordem ?? chaveTopoDoGrupo(cache.lacos, input.fixado ?? false);
    const novo = await criarLaco({ ...input, ordem }, somAtivo);
    // O laço já está gravado: falha na recarga não pode voltar como erro de criação,
    // senão o compositor fica aberto e o toque seguinte grava uma cópia.
    try {
      await recarregarCacheLacos(true);
    } catch (erro) {
      console.warn('Laço gravado, mas a recarga do mural falhou', erro);
    }
    if (!cache.lacos.some((l) => l.id === novo.id)) {
      cache = { ...cache, lacos: [novo, ...cache.lacos] };
      emitir();
    }
    return novo;
  };

  const aplicarMudancasTags = async (mudancas: MudancaTags[]) => {
    for (const mudanca of mudancas) await atualizarLaco({ id: mudanca.id, tags: mudanca.tags });
    if (mudancas.length > 0) await recarregarCacheLacos(true);
    return mudancas.length;
  };

  /** Renomeia a tag em todos os laços; se o nome novo já existe, as duas se fundem. */
  const renomearTag = (de: string, para: string) => aplicarMudancasTags(planejarRenomeTag(cache.lacos, de, para));

  /** Tira a tag de todos os laços. */
  const apagarTag = (tag: string) => aplicarMudancasTags(planejarRemocaoTag(cache.lacos, tag));

  const atualizar = async (input: AtualizarLacoInput) => {
    const editado = await atualizarLaco(input);
    await recarregarCacheLacos(true);
    return editado;
  };

  const alternarFixado = async (laco: Laco) => {
    const fixado = !laco.fixado;
    await atualizarLaco({ id: laco.id, fixado, ordem: chaveTopoDoGrupo(cache.lacos, fixado, laco.id) });
    await recarregarCacheLacos(true);
  };

  /** Arrastar e soltar (O-6, O-7): grava só o cartão movido. */
  const mover = async (id: string, destinoFixado: boolean, indice: number) => {
    const movimento = calcularMovimento(todosAtivosVisiveis, id, destinoFixado, indice);
    if (!movimento) return;
    await atualizarLaco(movimento);
    await recarregarCacheLacos(true);
  };

  /** Alt+setas (O-8): devolve a posição nova para o anúncio, ou null quando não move. */
  const moverUmaPosicao = async (id: string, direcao: -1 | 1) => {
    const movimento = calcularMovimentoUmaPosicao(todosAtivosVisiveis, id, direcao);
    if (!movimento) return null;
    await atualizarLaco({ id: movimento.id, ordem: movimento.ordem, fixado: movimento.fixado });
    await recarregarCacheLacos(true);
    return { posicao: movimento.posicao, total: movimento.total };
  };

  const alternarItemChecklist = async (laco: Laco, itemId: string) => {
    const itens = laco.itens.map((item) =>
      item.id === itemId ? { ...item, concluido: !item.concluido } : item
    );
    await atualizarLaco({ id: laco.id, itens });
    await recarregarCacheLacos(true);
  };

  const desfazer = async (id: string, somAtivo: boolean) => {
    const desfeito = await desfazerLaco(id, somAtivo);
    if (timerToast) clearTimeout(timerToast);
    cache = { ...cache, ultimoDesfeito: desfeito };
    await recarregarCacheLacos(true);
    timerToast = setTimeout(() => {
      cache = { ...cache, ultimoDesfeito: null };
      emitir();
    }, 6000);
    return desfeito;
  };

  const reamarrar = async (id: string, somAtivo: boolean) => {
    if (timerToast) clearTimeout(timerToast);
    cache = { ...cache, ultimoDesfeito: null };
    const restaurado = await reamarrarLaco(id, somAtivo);
    await recarregarCacheLacos(true);
    return restaurado;
  };

  const trazerAgendadoParaHoje = async (id: string) => {
    await atualizarLaco({ id, ocultoAte: null });
    await recarregarCacheLacos(true);
  };

  const moverParaMural = async (id: string, pastaId?: string | null) => {
    await atualizarLaco(pastaId === undefined ? { id, estado: 'ativo' } : { id, estado: 'ativo', pastaId });
    await recarregarCacheLacos(true);
  };

  const excluir = async (id: string) => {
    await excluirLaco(id);
    await recarregarCacheLacos(true);
  };

  /** Lote do modo seleção: grava cada laço e recarrega o mural uma vez só no fim, mesmo se um falhar. */
  const emLote = async (ids: readonly string[], gravar: (id: string) => Promise<unknown>) => {
    try {
      for (const id of ids) await gravar(id);
    } finally {
      await recarregarCacheLacos(true);
    }
  };
  const excluirVarios = (ids: readonly string[]) => emLote(ids, excluirLaco);
  /** pastaId null é "Sem pasta"; é a mesma gravação do mover de um laço só. */
  const moverVariosParaPasta = (ids: readonly string[], pastaId: string | null) =>
    emLote(ids, (id) => atualizarLaco({ id, pastaId }));

  const enviarNotificacaoResumoHoje = async () => {
    await dispararResumoDiarioSeNecessario(estado.lacos, true);
  };

  const dispensarAvisoDesfeito = () => {
    if (timerToast) clearTimeout(timerToast);
    cache = { ...cache, ultimoDesfeito: null };
    emitir();
  };

  const solicitarFocoNovoLaco = () => {
    cache = { ...cache, gatilhoFocoNovo: cache.gatilhoFocoNovo + 1 };
    emitir();
  };

  return {
    carregado: estado.carregado,
    ativosFixados,
    ativosOutros,
    agendados,
    desfeitos,
    entrada,
    totalEntrada,
    moverParaMural,
    vencendoHoje,
    totalAtivos: todosAtivosVisiveis.length,
    totalAgendados: todosAgendados.length,
    totalDesfeitos: todosDesfeitos.length,
    totalVencendoHoje: vencendoHoje.length,
    /** Contador do lugar Hoje: vence hoje ou atrasado, ainda amarrado. */
    totalLugarHoje: todosAtivosVisiveis.filter(ehDeHoje).length,
    estaAtrasado,
    totalPendentesAgora: idsPendentesAgora.size,
    tagsEmUso,
    /** Todos os laços carregados, para a página de tags contar uso por tag. */
    todosLacos: estado.lacos,
    contarLacosComTag: (tag: string) => estado.lacos.filter((l) => temTag(l.tags, tag)).length,
    contarLacosNaPasta: (pastaId: string) => contarLacosDaPasta(estado.lacos, pastaId),
    renomearTag,
    apagarTag,
    quantidadeVencidos,
    ultimoDesfeito: estado.ultimoDesfeito,
    gatilhoFocoNovo: estado.gatilhoFocoNovo,
    criar,
    atualizar,
    alternarFixado,
    mover,
    moverUmaPosicao,
    alternarItemChecklist,
    desfazer,
    reamarrar,
    trazerAgendadoParaHoje,
    excluir,
    excluirVarios,
    moverVariosParaPasta,
    enviarNotificacaoResumoHoje,
    importarImagem: lerArquivoImagem,
    dispensarAvisoDesfeito,
    solicitarFocoNovoLaco,
    salvarRascunho: salvarRascunhoCompositor,
    limparRascunho: limparRascunhoCompositor,
    abrirMuralNativo: acoesJanela.abrirMural,
    iniciarArrasteJanela: acoesJanela.iniciarArrasteJanelaAtual,
  };
}
