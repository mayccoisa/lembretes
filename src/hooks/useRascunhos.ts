import { useSyncExternalStore } from 'react';
import type { NovoLacoInput } from '../contracts/laco';
import {
  AVISO_RASCUNHO_NA_ENTRADA,
  camposParaEntrada,
  DONO_LOCAL,
  ordenarRascunhos,
  rascunhosExcedentes,
  type AudioRascunho,
  type Rascunho,
} from '../contracts/rascunho';
import { TEXTO_PROVISORIO } from '../contracts/textoACaminho';
import { recarregarCacheLacos } from './useLacos';
import { criarLaco } from '../services/lacosService';
import { apagarRascunho as apagarNoBanco, gravarRascunho, listarRascunhos } from '../services/rascunhosService';

/**
 * Loja reativa dos rascunhos de lembrete (padrão de useLacos: estado de módulo e
 * useSyncExternalStore). O compositor carrega este módulo sob demanda: nada disto entra no boot.
 */

export interface EstadoRascunhos {
  /** Rascunhos à vista, mais recente primeiro (sem os que estão saindo como laço agora). */
  lista: Rascunho[];
  carregado: boolean;
  /** Aviso discreto de que o mais antigo foi para a Entrada; null sem aviso. */
  aviso: string | null;
}

interface Portas {
  observarDono: (aoMudar: (dono: string) => void) => () => void;
  criarNaEntrada: (input: NovoLacoInput) => Promise<{ id: string }>;
  /** Sobe o áudio para a fila e devolve a entrada; null sem conta ou sem cota. */
  enviarAudio: (dono: string, audio: AudioRascunho) => Promise<string | null>;
  vincular: (entradaId: string, lacoId: string) => void;
}

const portasPadrao: Portas = {
  observarDono: (aoMudar) => {
    let ativo = true;
    let parar: (() => void) | undefined;
    // Sem resposta da conta em 2 s (sem rede, sem configuração), vale a chave local.
    const reserva = setTimeout(() => aoMudar(DONO_LOCAL), 2000);
    import('../services/contaService')
      .then(({ observarConta }) => {
        if (!ativo) return;
        parar = observarConta((conta) => {
          clearTimeout(reserva);
          aoMudar(conta?.uid ?? DONO_LOCAL);
        });
      })
      .catch(() => {
        clearTimeout(reserva);
        aoMudar(DONO_LOCAL);
      });
    return () => {
      ativo = false;
      clearTimeout(reserva);
      parar?.();
    };
  },
  criarNaEntrada: async (input) => {
    const laco = await criarLaco(input, false);
    await recarregarCacheLacos(true).catch(() => undefined);
    return laco;
  },
  enviarAudio: async (dono, audio) => {
    if (dono === DONO_LOCAL) return null;
    const servico = await import('../services/transcricaoService');
    const cota = await servico.obterCotaVoz(dono).catch(() => null);
    if (cota?.esgotada) return null;
    return servico.enviarAudio(dono, audio.audio, audio.segundos, audio.extensao);
  },
  vincular: (entradaId, lacoId) => {
    void import('../services/textoACaminhoService').then((m) => m.vincular(entradaId, lacoId));
  },
};

let portas: Portas = portasPadrao;
let dono: string | null = null;
let todos: Rascunho[] = [];
let estado: EstadoRascunhos = { lista: [], carregado: false, aviso: null };
const ocultos = new Set<string>();
const ouvintes = new Set<() => void>();
let pararDono: (() => void) | null = null;
let esperasDono: Array<(d: string) => void> = [];
// Uma escrita por vez: dois guardar seguidos não mandam o mesmo rascunho para a Entrada.
let fila: Promise<unknown> = Promise.resolve();

function emitir(): void {
  estado = { ...estado, lista: ordenarRascunhos(todos.filter((r) => !ocultos.has(r.id))) };
  for (const ouvinte of ouvintes) ouvinte();
}

function iniciar(): void {
  if (pararDono) return;
  pararDono = portas.observarDono((novo) => {
    if (novo === dono) return;
    dono = novo;
    const esperando = esperasDono;
    esperasDono = [];
    for (const resolver of esperando) resolver(novo);
    void recarregar();
  });
}

function donoPronto(): Promise<string> {
  iniciar();
  return dono ? Promise.resolve(dono) : new Promise((resolver) => esperasDono.push(resolver));
}

async function recarregar(): Promise<void> {
  const atual = await donoPronto();
  const lidos = await listarRascunhos(atual).catch(() => []);
  if (atual !== dono) return;
  todos = lidos;
  estado = { ...estado, carregado: true };
  emitir();
}

function enfileirar<T>(tarefa: () => Promise<T>): Promise<T> {
  const proxima = fila.then(tarefa, tarefa);
  fila = proxima.catch(() => undefined);
  return proxima;
}

export function observarRascunhos(ouvinte: () => void): () => void {
  ouvintes.add(ouvinte);
  iniciar();
  return () => {
    ouvintes.delete(ouvinte);
  };
}

export function lerEstadoRascunhos(): EstadoRascunhos {
  return estado;
}

export function useRascunhos(): EstadoRascunhos {
  return useSyncExternalStore(observarRascunhos, lerEstadoRascunhos, lerEstadoRascunhos);
}

/** Quantos rascunhos à vista: é o número do chip. */
export function observarContagemRascunhos(aoMudar: (n: number) => void): () => void {
  const avisar = () => aoMudar(estado.lista.length);
  avisar();
  return observarRascunhos(avisar);
}

export interface GuardarRascunhoInput {
  /** Rascunho reaberto: atualiza o mesmo em vez de criar outro. */
  id?: string | null;
  campos: NovoLacoInput;
  audio: AudioRascunho | null;
  /** Fora da lista enquanto o laço está saindo (voz em segundo plano); não conta para o limite. */
  oculto?: boolean;
}

function novoId(): string {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `rascunho-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Grava no IndexedDB e só então resolve (regra 6: quem chama limpa o compositor depois).
 * Passou de LIMITE_RASCUNHOS, o mais antigo vira laço na Entrada antes de sair da lista.
 */
export function guardarRascunho(input: GuardarRascunhoInput): Promise<Rascunho> {
  return enfileirar(async () => {
    const atualDono = await donoPronto();
    const agora = new Date().toISOString();
    const anterior = input.id ? todos.find((r) => r.id === input.id) : undefined;
    const rascunho: Rascunho = {
      id: anterior?.id ?? input.id ?? novoId(),
      dono: atualDono,
      campos: input.campos,
      audio: input.audio,
      criadoEm: anterior?.criadoEm ?? agora,
      atualizadoEm: agora,
    };
    await gravarRascunho(rascunho);
    todos = [...todos.filter((r) => r.id !== rascunho.id), rascunho];
    if (input.oculto) ocultos.add(rascunho.id);
    else ocultos.delete(rascunho.id);
    emitir();
    if (!input.oculto) await mandarExcedentesParaEntrada(atualDono);
    return rascunho;
  });
}

async function mandarExcedentesParaEntrada(atualDono: string): Promise<void> {
  const visiveis = todos.filter((r) => !ocultos.has(r.id));
  for (const velho of rascunhosExcedentes(visiveis)) {
    // Primeiro o laço existe na Entrada, depois o rascunho sai: nada se perde no meio.
    try {
      await amarrarNaEntrada(atualDono, velho);
    } catch (erro) {
      console.warn('O rascunho mais antigo ficou guardado: não deu para levar à Entrada', erro);
      continue;
    }
    await apagarNoBanco(velho.id).catch(() => undefined);
    todos = todos.filter((r) => r.id !== velho.id);
    estado = { ...estado, aviso: AVISO_RASCUNHO_NA_ENTRADA };
    emitir();
  }
}

async function amarrarNaEntrada(atualDono: string, r: Rascunho): Promise<void> {
  let entradaId: string | null = null;
  if (r.audio) entradaId = await portas.enviarAudio(atualDono, r.audio).catch(() => null);
  const laco = await portas.criarNaEntrada(camposParaEntrada(r, entradaId ? TEXTO_PROVISORIO : null));
  if (entradaId) portas.vincular(entradaId, laco.id);
}

/**
 * Laço amarrado de um rascunho reaberto com áudio ainda sem texto: o áudio vai para a fila e o
 * texto entra no laço quando chegar. Devolve false se não deu (sem conta, sem cota, sem rede).
 */
export async function entregarAudioAoLaco(lacoId: string, audio: AudioRascunho): Promise<boolean> {
  const atualDono = await donoPronto();
  const entradaId = await portas.enviarAudio(atualDono, audio).catch(() => null);
  if (!entradaId) return false;
  portas.vincular(entradaId, lacoId);
  return true;
}

/** Apaga de verdade (o laço foi amarrado, ou a pessoa confirmou o Apagar). */
export function apagarRascunho(id: string): Promise<void> {
  return enfileirar(async () => {
    await apagarNoBanco(id);
    todos = todos.filter((r) => r.id !== id);
    ocultos.delete(id);
    emitir();
  });
}

/** Volta à lista um rascunho que estava oculto enquanto o laço saía (o envio falhou). */
export function mostrarRascunho(id: string): void {
  if (ocultos.delete(id)) {
    emitir();
    void enfileirar(async () => mandarExcedentesParaEntrada(await donoPronto()));
  }
}

export function dispensarAvisoRascunhos(): void {
  if (!estado.aviso) return;
  estado = { ...estado, aviso: null };
  emitir();
}

/** Só para testes: troca as portas externas e zera a loja. */
export function reiniciarLojaRascunhos(novas: Partial<Portas> = {}): void {
  pararDono?.();
  pararDono = null;
  portas = { ...portasPadrao, ...novas };
  dono = null;
  todos = [];
  ocultos.clear();
  esperasDono = [];
  fila = Promise.resolve();
  estado = { lista: [], carregado: false, aviso: null };
}

/** Leitura direta do que está gravado no aparelho para um dono, incluindo os ocultos. */
export function listarRascunhosGravados(dono: string): Promise<Rascunho[]> {
  return listarRascunhos(dono);
}
