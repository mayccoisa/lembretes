import { useCallback, useEffect, useState } from 'react';
import type { ConexaoIa } from '../contracts/conexoesIa';

interface EstadoConexoes {
  carregando: boolean;
  conexoes: ConexaoIa[];
  erro: boolean;
}

const VAZIO: EstadoConexoes = { carregando: false, conexoes: [], erro: false };

/**
 * Conexões de IA da conta logada. O serviço (e o Firestore) entra por import dinâmico
 * para não pesar no boot: o cartão da lateral nasce como "Conecte sua IA" e vira
 * "IA conectada" quando a primeira leitura chega. Sem uid, lista vazia.
 */
export function useConexoesIa(uid: string | null | undefined) {
  const [estado, setEstado] = useState<EstadoConexoes>(VAZIO);

  useEffect(() => {
    if (!uid) {
      setEstado(VAZIO);
      return;
    }
    let vivo = true;
    let parar = () => {};
    setEstado((atual) => ({ ...atual, carregando: true, erro: false }));
    import('../services/conexoesIaService')
      .then((servico) => {
        if (!vivo) return;
        parar = servico.observarConexoesIa(
          uid,
          (conexoes) => vivo && setEstado({ carregando: false, conexoes, erro: false }),
          () => vivo && setEstado({ carregando: false, conexoes: [], erro: true }),
        );
      })
      .catch(() => vivo && setEstado({ carregando: false, conexoes: [], erro: true }));
    return () => {
      vivo = false;
      parar();
    };
  }, [uid]);

  const desconectar = useCallback(
    async (conexaoId: string) => {
      if (!uid) return;
      const servico = await import('../services/conexoesIaService');
      await servico.desconectarIa(uid, conexaoId);
      // O snapshot confirma; tirar já da lista evita a linha piscar até ele chegar.
      setEstado((atual) => ({ ...atual, conexoes: atual.conexoes.filter((c) => c.id !== conexaoId) }));
    },
    [uid],
  );

  return { ...estado, conectada: estado.conexoes.length > 0, desconectar };
}
