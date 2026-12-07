import { useCallback, useEffect, useRef, useState } from 'react';
import { acaoDoAtalhoVoz, apertoValido, rotuloDoAtalho } from '../contracts/vozRapida';
import type { UseTranscricao } from './useTranscricao';

const carregarAtalho = () => import('../services/atalhoVozService');

const MS_AVISO = 3000;
/** Erro que dá para repetir fica mais tempo: a barrinha mostra o botão de tentar de novo. */
const MS_ERRO_REPETIVEL = 10000;

export interface UseVozRapida {
  /** Começa a gravar pelo clique longo; sem conta logada, só avisa. */
  comecar: () => void;
  /** Para a gravação aberta pelo clique longo ou pelo atalho. */
  terminar: () => void;
  /** Aviso curto que o dedo mostra por alguns segundos (sem conta logada, atalho ocupado). */
  aviso: string | null;
}

const AVISO_SEM_CONTA = 'A voz precisa de uma conta. Entre pelo mural.';
const AVISO_OCUPADO = 'Ainda transcrevendo o último áudio.';

/**
 * Voz sem abrir o mural (Fatia 4): o atalho global alterna gravar e parar (A-5), e o clique longo
 * no dedo grava enquanto segura (A-6). O texto segue o caminho de sempre da transcrição (A-7).
 * Roda só na janela do dedo, que é quem registra o atalho global.
 */
export function useVozRapida(transcricao: UseTranscricao, atalho: string, ativo: boolean): UseVozRapida {
  const [aviso, setAviso] = useState<string | null>(null);
  const ultimoApertoRef = useRef<number | null>(null);
  const transcricaoRef = useRef(transcricao);
  transcricaoRef.current = transcricao;

  useEffect(() => {
    if (!aviso) return;
    const id = window.setTimeout(() => setAviso(null), MS_AVISO);
    return () => window.clearTimeout(id);
  }, [aviso]);

  // No dedo, erro e pronto são breves (A-8): o erro vira aviso e o dedo volta ao normal sozinho.
  const etapaAtual = transcricao.etapa;
  useEffect(() => {
    if (!ativo) return;
    if (etapaAtual.etapa !== 'erro' && etapaAtual.etapa !== 'pronto') return;
    const ms = etapaAtual.etapa === 'erro' && etapaAtual.podeRepetir ? MS_ERRO_REPETIVEL : MS_AVISO;
    const id = window.setTimeout(() => transcricaoRef.current.dispensar(), ms);
    return () => window.clearTimeout(id);
  }, [ativo, etapaAtual]);

  const comecar = useCallback(() => {
    const t = transcricaoRef.current;
    const acao = acaoDoAtalhoVoz(t.etapa, t.disponivel);
    if (acao === 'indisponivel') setAviso(AVISO_SEM_CONTA);
    else if (acao === 'ocupado') setAviso(AVISO_OCUPADO);
    else if (acao === 'gravar') {
      if (t.etapa.etapa === 'erro' || t.etapa.etapa === 'pronto') t.dispensar();
      t.gravar();
    }
  }, []);

  const terminar = useCallback(() => {
    if (transcricaoRef.current.etapa.etapa === 'gravando') transcricaoRef.current.parar();
  }, []);

  const alternar = useCallback(() => {
    const agora = Date.now();
    if (!apertoValido(ultimoApertoRef.current, agora)) return;
    ultimoApertoRef.current = agora;
    if (acaoDoAtalhoVoz(transcricaoRef.current.etapa, transcricaoRef.current.disponivel) === 'parar') terminar();
    else comecar();
  }, [comecar, terminar]);

  useEffect(() => {
    if (!ativo || !atalho) return;
    let ativoAinda = true;
    let soltar: (() => void) | undefined;
    void carregarAtalho()
      .then(({ registrarAtalhoVoz }) => registrarAtalhoVoz(atalho, alternar))
      .then((fn) => {
        if (ativoAinda) soltar = fn;
        else fn();
      })
      .catch(() => {
        if (ativoAinda) setAviso(`Não deu para usar ${rotuloDoAtalho(atalho)}. Escolha outra combinação no mural.`);
      });
    return () => {
      ativoAinda = false;
      soltar?.();
    };
  }, [ativo, atalho, alternar]);

  return { comecar, terminar, aviso };
}
