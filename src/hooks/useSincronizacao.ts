import { useEffect, useSyncExternalStore } from 'react';
import { observarConta } from '../services/contaService';
import {
  tauriAssinarMudancas, tauriContaSincronizada, tauriVersaoExternaBanco, tauriVincularConta,
} from '../services/tauriBridge';

import type { FaseSincronizacao as Fase } from '../contracts/statusSincronizacao';

type Estado = { fase: Fase; uid: string | null; ultimaEmDia: number | null };

let estado: Estado = { fase: 'iniciando', uid: null, ultimaEmDia: null };
let reiniciar: (() => void) | null = null;
let pendente: Promise<void> = Promise.resolve();
const ouvintes = new Set<() => void>();

function conexaoAtual() {
  return typeof navigator === 'undefined' ? true : navigator.onLine !== false;
}

function assinarConexao(ouvinte: () => void) {
  window.addEventListener('online', ouvinte);
  window.addEventListener('offline', ouvinte);
  return () => {
    window.removeEventListener('online', ouvinte);
    window.removeEventListener('offline', ouvinte);
  };
}

function assinar(ouvinte: () => void) {
  ouvintes.add(ouvinte);
  return () => { ouvintes.delete(ouvinte); };
}

function publicar(fase: Fase, uid: string | null) {
  const mesmaConta = estado.uid === uid;
  const ultimaEmDia = fase === 'em-dia' ? Date.now() : mesmaConta ? estado.ultimaEmDia : null;
  estado = { fase, uid, ultimaEmDia };
  for (const ouvinte of ouvintes) ouvinte();
}

function iniciarConta(uid: string) {
  const controle = new AbortController();
  const { signal } = controle;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let sonda: ReturnType<typeof setInterval> | undefined;
  let cancelarLocal: (() => void) | undefined;
  let cancelarRemoto: (() => void) | undefined;
  let versaoDb: number | undefined;
  let motor: typeof import('../services/sincronizacaoService') | undefined;

  function falhou(erro: unknown) {
    if (signal.aborted) return;
    console.warn('Sincronização dos Lembretes interrompida', erro);
    publicar('erro', uid);
  }

  function solicitar(espera = 500) {
    if (signal.aborted) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      pendente = pendente.then(async () => {
        if (signal.aborted || !motor) return;
        publicar('sincronizando', uid);
        const { precisaRepetir, falhas } = await motor.sincronizarLembretes(uid, signal);
        if (signal.aborted) return;
        publicar(falhas ? 'erro' : 'em-dia', uid);
        if (precisaRepetir || falhas) solicitar(falhas ? 60_000 : 500);
      }).catch((erro: unknown) => {
        falhou(erro);
        solicitar(60_000);
      });
    }, espera);
  }

  async function configurar() {
    const vinculo = await tauriContaSincronizada();
    if (signal.aborted) return;
    if (vinculo !== uid) {
      publicar(vinculo ? 'outra-conta' : 'desligada', uid);
      return;
    }
    publicar('sincronizando', uid);
    motor = await import('../services/sincronizacaoService');
    if (signal.aborted) return;
    const desconectar = await tauriAssinarMudancas(() => solicitar());
    if (signal.aborted) {
      desconectar();
      return;
    }
    cancelarLocal = desconectar;
    cancelarRemoto = motor.acompanharRemotos(uid, () => solicitar(), falhou);
    sonda = setInterval(() => {
      void tauriVersaoExternaBanco().then((versao) => {
        if (versao !== versaoDb) solicitar();
        versaoDb = versao;
      }).catch(falhou);
    }, 15_000);
    solicitar(0);
  }

  void configurar().catch(falhou);
  return () => {
    controle.abort();
    clearTimeout(timer);
    clearInterval(sonda);
    cancelarLocal?.();
    cancelarRemoto?.();
  };
}

export function ControladorSincronizacao() {
  useEffect(() => {
    let cancelarConta: (() => void) | undefined;
    let uid: string | null = null;
    const atualizar = () => {
      cancelarConta?.();
      if (!uid) {
        publicar('desligada', null);
        return;
      }
      publicar('iniciando', uid);
      cancelarConta = iniciarConta(uid);
    };
    reiniciar = atualizar;
    const aoVoltarConexao = () => { if (estado.fase === 'erro') atualizar(); };
    window.addEventListener('online', aoVoltarConexao);
    const cancelarAuth = observarConta((conta) => {
      uid = conta?.uid ?? null;
      atualizar();
    });
    return () => {
      cancelarAuth();
      window.removeEventListener('online', aoVoltarConexao);
      cancelarConta?.();
      reiniciar = null;
    };
  }, []);
  return null;
}

export function useSincronizacao() {
  const atual = useSyncExternalStore(assinar, () => estado, () => estado);
  const online = useSyncExternalStore(assinarConexao, conexaoAtual, () => true);
  async function ativar() {
    if (!atual.uid || atual.fase !== 'desligada') return;
    try {
      await tauriVincularConta(atual.uid);
      reiniciar?.();
    } catch (erro) {
      console.warn('Não foi possível vincular a conta ao SQLite', erro);
      publicar('erro', atual.uid);
    }
  }
  return { ...atual, online, ativar, tentarNovamente: () => reiniciar?.() };
}
