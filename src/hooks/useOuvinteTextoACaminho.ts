import { useEffect, useRef, useState } from 'react';
import type { AtualizarLacoInput } from '../contracts/laco';
import { lerEstadoCacheLacos } from './useLacos';
import { useVinculosTexto } from './useTextoACaminho';
import { aplicarEntrada } from '../services/textoACaminhoService';

export interface Props {
  atualizar: (input: AtualizarLacoInput) => Promise<unknown>;
}

const carregarTranscricao = () => import('../services/transcricaoService');
const carregarConta = () => import('../services/contaService');

function novoId(): string {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `item-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

/**
  * Escuta na fila as transcrições de laços já amarrados e põe o texto no laço quando
 * chega. Montado uma vez no mural; carregado sob demanda para não pesar no boot.
 */
export function useOuvinteTextoACaminho({ atualizar }: Props): void {
  const vinculos = useVinculosTexto();
  const [uid, setUid] = useState<string | null>(null);
  const atualizarRef = useRef(atualizar);
  atualizarRef.current = atualizar;

  useEffect(() => {
    let ativo = true;
    let parar: (() => void) | undefined;
    carregarConta()
      .then(({ observarConta }) => {
        if (ativo) parar = observarConta((conta) => setUid(conta?.uid ?? null));
      })
      .catch(() => setUid(null));
    return () => {
      ativo = false;
      parar?.();
    };
  }, []);

  // Só escuta quem espera sem erro; "Tentar de novo" zera o erro e a escuta volta.
  const esperando = vinculos.filter((v) => !v.erro);
  const chave = esperando.map((v) => `${v.entradaId}>${v.lacoId}`).join('|');

  useEffect(() => {
    if (!uid || esperando.length === 0) return;
    let encerrado = false;
    const paradas: Array<() => void> = [];
    void carregarTranscricao().then((servico) => {
      if (encerrado) return;
      for (const vinculo of esperando) {
        paradas.push(
          servico.observarEntrada(
            uid,
            vinculo.entradaId,
            (entrada) => {
              if (encerrado) return;
              void aplicarEntrada(vinculo, entrada, {
                lerLaco: (id) => lerEstadoCacheLacos().lacos.find((l) => l.id === id),
                atualizar: (input) => atualizarRef.current(input),
                apagarEntrada: (id) => servico.apagarEntrada(uid, id),
                novoId,
              });
            },
            () => undefined,
          ),
        );
      }
    });
    return () => {
      encerrado = true;
      for (const parar of paradas) parar();
    };
    // chave resume a lista que importa; esperando muda de identidade a cada render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, chave]);


}
