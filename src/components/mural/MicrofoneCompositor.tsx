import { Mic, RotateCcw, Square } from 'lucide-react';
import { formatarTempo, LIMITE_SEGUNDOS_AUDIO, type EtapaTranscricao } from '../../contracts/transcricao';
import { Botao } from '../ui/Botao';

interface BotaoMicrofoneProps {
  etapa: EtapaTranscricao;
  aoGravar: () => void;
  aoParar: () => void;
}

const OCUPADO: ReadonlyArray<EtapaTranscricao['etapa']> = ['enviando', 'na_fila', 'transcrevendo'];

export function BotaoMicrofone({ etapa, aoGravar, aoParar }: BotaoMicrofoneProps) {
  if (etapa.etapa === 'gravando') {
    return (
      <Botao variante="primario" onClick={aoParar} aria-label="Parar gravação e transcrever">
        <Square className="h-3.5 w-3.5" />
        <span>Parar</span>
      </Botao>
    );
  }
  return (
    <Botao
      variante="suave"
      onClick={aoGravar}
      disabled={OCUPADO.includes(etapa.etapa)}
      title="Gravar até 2 minutos e transcrever"
      aria-label="Gravar áudio para transcrever"
    >
      <Mic className="h-3.5 w-3.5" />
      <span>Falar</span>
    </Botao>
  );
}

interface StatusTranscricaoProps {
  etapa: EtapaTranscricao;
  aoTentarDeNovo: () => void;
  aoDispensar: () => void;
}

/** Linha de estado da transcrição, logo abaixo do texto do compositor. */
export function StatusTranscricao({ etapa, aoTentarDeNovo, aoDispensar }: StatusTranscricaoProps) {
  if (etapa.etapa === 'parado') return null;
  if (etapa.etapa === 'erro') {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-2 px-1 text-xs text-danger">
        <span>{etapa.mensagem}</span>
        {etapa.podeRepetir && (
          <Botao variante="suave" onClick={aoTentarDeNovo}>
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Tentar de novo</span>
          </Botao>
        )}
        <Botao variante="fantasma" onClick={aoDispensar}>
          Fechar aviso
        </Botao>
      </div>
    );
  }
  const frase =
    etapa.etapa === 'gravando'
      ? `Gravando ${formatarTempo(etapa.segundos)} de ${formatarTempo(LIMITE_SEGUNDOS_AUDIO)}`
      : etapa.etapa === 'enviando'
        ? 'Enviando o áudio'
        : etapa.etapa === 'na_fila'
          ? 'Na fila. Se o transcritor estiver desligado, o texto chega quando ele ligar.'
          : etapa.etapa === 'transcrevendo'
            ? 'Transcrevendo'
            : 'Texto transcrito. Revise antes de amarrar.';
  return (
    <p role="status" aria-live="polite" className="px-1 text-xs text-ink-muted">
      {frase}
    </p>
  );
}
