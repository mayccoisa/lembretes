import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ehArquivoDeAudio,
  extensaoDoAudio,
  LIMITE_BYTES_AUDIO,
  recusaDoAudio,
  type EtapaTranscricao,
  type ExtensaoAudio,
} from '../contracts/transcricao';

// Gravação e fila só carregam quando preciso: o boot não paga por elas.
const carregarServico = () => import('../services/transcricaoService');
const carregarGravador = () => import('../services/gravadorAudio');
const carregarConta = () => import('../services/contaService');

type Receptor = (texto: string) => void;

interface AudioEmMaos {
  audio: Blob;
  segundos: number;
  extensao: ExtensaoAudio;
}

export interface UseTranscricao {
  disponivel: boolean;
  etapa: EtapaTranscricao;
  gravar: () => void;
  parar: () => void;
  enviarArquivo: (arquivo: File) => void;
  tentarDeNovo: () => void;
  dispensar: () => void;
  registrarReceptor: (receptor: Receptor | null) => void;
}

const ERRO_ENVIO = 'Não deu para enviar o áudio. Confira a internet e tente de novo.';

/**
 * Microfone do compositor. O texto pronto vai ao compositor aberto; se ele já fechou,
 * aoTextoSemCompositor cria o laço novo marcado como transcrito.
 */
export function useTranscricao(aoTextoSemCompositor: (texto: string) => Promise<void>): UseTranscricao {
  const [uid, setUid] = useState<string | null>(null);
  const [disponivel, setDisponivel] = useState(false);
  const [etapa, setEtapa] = useState<EtapaTranscricao>({ etapa: 'parado' });
  const [entradaId, setEntradaId] = useState<string | null>(null);
  const [escuta, setEscuta] = useState(0);
  const receptorRef = useRef<Receptor | null>(null);
  const gravacaoRef = useRef<{ parar: () => void; cancelar: () => void } | null>(null);
  const ultimoAudioRef = useRef<AudioEmMaos | null>(null);
  const semCompositorRef = useRef(aoTextoSemCompositor);
  semCompositorRef.current = aoTextoSemCompositor;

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

  useEffect(() => {
    let ativo = true;
    setDisponivel(false);
    setEntradaId(null);
    if (!uid) return;
    void carregarServico().then(async (servico) => {
      const liberada = await servico.contaLiberada(uid);
      if (!ativo) return;
      setDisponivel(liberada);
      const pendente = liberada ? servico.lerPendencia(uid) : null;
      if (pendente) {
        setEtapa({ etapa: 'na_fila' });
        setEntradaId(pendente);
      }
    });
    return () => {
      ativo = false;
    };
  }, [uid]);

  // Escuta a entrada até pronta ou erro.
  useEffect(() => {
    if (!uid || !entradaId) return;
    let encerrado = false;
    let parar: (() => void) | undefined;
    const fechar = () => {
      encerrado = true;
      parar?.();
    };
    void carregarServico().then((servico) => {
      if (encerrado) return;
      const terminar = (proxima: EtapaTranscricao) => {
        servico.guardarPendencia(uid, null);
        setEntradaId(null);
        setEtapa(proxima);
        void servico.apagarEntrada(uid, entradaId).catch(() => undefined);
      };
      parar = servico.observarEntrada(
        uid,
        entradaId,
        (entrada) => {
          if (encerrado) return;
          if (!entrada) {
            fechar();
            terminar({ etapa: 'erro', mensagem: 'A transcrição não está mais na fila. Grave de novo.', podeRepetir: Boolean(ultimoAudioRef.current) });
          } else if (entrada.status === 'na_fila') setEtapa({ etapa: 'na_fila' });
          else if (entrada.status === 'transcrevendo') setEtapa({ etapa: 'transcrevendo' });
          else if (entrada.status === 'pronta') {
            fechar();
            const texto = entrada.texto?.trim() ?? '';
            const receptor = receptorRef.current;
            const entregar = receptor ? Promise.resolve(receptor(texto)) : semCompositorRef.current(texto);
            entregar
              .then(() => {
                ultimoAudioRef.current = null;
                terminar({ etapa: 'pronto' });
              })
              .catch(() =>
                // A entrada fica na fila para a próxima tentativa: o texto não se perde.
                setEtapa({ etapa: 'erro', mensagem: 'O texto chegou, mas não deu para salvar o laço. Tente de novo.', podeRepetir: true }),
              );
          } else {
            fechar();
            terminar({ etapa: 'erro', mensagem: entrada.erro ?? 'A transcrição falhou.', podeRepetir: Boolean(ultimoAudioRef.current) });
          }
        },
        () => {
          fechar();
          setEtapa({ etapa: 'erro', mensagem: 'Perdemos a conexão com a fila. Confira a internet e tente de novo.', podeRepetir: true });
        },
      );
    });
    return fechar;
  }, [uid, entradaId, escuta]);

  const enviar = useCallback(
    async (dados: AudioEmMaos) => {
      if (!uid) return;
      ultimoAudioRef.current = dados;
      setEtapa({ etapa: 'enviando' });
      try {
        const servico = await carregarServico();
        const id = await servico.enviarAudio(uid, dados.audio, dados.segundos, dados.extensao);
        servico.guardarPendencia(uid, id);
        setEtapa({ etapa: 'na_fila' });
        setEntradaId(id);
      } catch {
        setEtapa({ etapa: 'erro', mensagem: ERRO_ENVIO, podeRepetir: true });
      }
    },
    [uid],
  );

  const gravar = useCallback(() => {
    if (gravacaoRef.current || !uid) return;
    setEtapa({ etapa: 'gravando', segundos: 0 });
    void carregarGravador().then(async (gravador) => {
      if (!gravador.gravacaoDisponivel()) {
        setEtapa({ etapa: 'erro', mensagem: 'Este navegador não grava áudio. Arraste um arquivo de áudio para o compositor.', podeRepetir: false });
        return;
      }
      try {
        gravacaoRef.current = await gravador.iniciarGravacao(
          (segundos) => setEtapa({ etapa: 'gravando', segundos }),
          ({ audio, segundos }) => {
            gravacaoRef.current = null;
            void enviar({ audio, segundos, extensao: 'webm' });
          },
        );
      } catch (erro) {
        gravacaoRef.current = null;
        const mensagem =
          erro instanceof gravador.PermissaoNegada
            ? 'O microfone está bloqueado. Libere o acesso nas permissões do navegador ou do Windows e tente de novo.'
            : 'Nenhum microfone encontrado. Conecte um e tente de novo.';
        setEtapa({ etapa: 'erro', mensagem, podeRepetir: false });
      }
    });
  }, [uid, enviar]);

  const parar = useCallback(() => gravacaoRef.current?.parar(), []);

  const enviarArquivo = useCallback(
    (arquivo: File) => {
      if (!ehArquivoDeAudio(arquivo)) return;
      void (async () => {
        const extensao = extensaoDoAudio(arquivo.name, arquivo.type);
        let segundos: number | null = null;
        if (extensao && arquivo.size <= LIMITE_BYTES_AUDIO) {
          const { medirDuracao } = await carregarGravador();
          segundos = await medirDuracao(arquivo);
        }
        const recusa = recusaDoAudio(arquivo.size, segundos, extensao);
        if (recusa || !extensao || segundos === null) {
          setEtapa({ etapa: 'erro', mensagem: recusa ?? 'Arquivo de áudio inválido.', podeRepetir: false });
          return;
        }
        await enviar({ audio: arquivo, segundos, extensao });
      })();
    },
    [enviar],
  );

  const tentarDeNovo = useCallback(() => {
    if (entradaId) {
      setEtapa({ etapa: 'na_fila' });
      setEscuta((n) => n + 1);
    } else if (ultimoAudioRef.current) void enviar(ultimoAudioRef.current);
  }, [entradaId, enviar]);

  const dispensar = useCallback(() => {
    gravacaoRef.current?.cancelar();
    gravacaoRef.current = null;
    setEtapa({ etapa: 'parado' });
  }, []);

  const registrarReceptor = useCallback((receptor: Receptor | null) => {
    receptorRef.current = receptor;
  }, []);

  return { disponivel, etapa, gravar, parar, enviarArquivo, tentarDeNovo, dispensar, registrarReceptor };
}
