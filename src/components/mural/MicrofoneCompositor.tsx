import { Mic, RotateCcw, Square, X } from 'lucide-react';
import {
  formatarTempo,
  LIMITE_SEGUNDOS_AUDIO,
  segundosRestantesParaAviso,
  type EtapaTranscricao,
} from '../../contracts/transcricao';
import { Botao } from '../ui/Botao';

interface BotaoMicrofoneProps {
  etapa: EtapaTranscricao;
  /** Nível da voz de 0 a 1, desenhado no medidor enquanto grava. */
  nivel?: number;
  aoGravar: () => void;
  aoParar: () => void;
  /** Descarta a gravação sem enviar. Sem ele, o botão Cancelar não aparece. */
  aoCancelar?: () => void;
}

const BARRAS_MEDIDOR = 5;

/**
 * Medidor discreto da voz (A-1). Decorativo: a frase de estado já diz que está gravando.
 * Com movimento reduzido as barras não crescem; só acendem.
 */
export function MedidorNivel({ nivel }: { nivel: number }) {
  const n = Math.min(1, Math.max(0, nivel)) * BARRAS_MEDIDOR;
  return (
    <span aria-hidden="true" data-medidor-nivel className="flex h-4 items-end gap-0.5 px-1">
      {Array.from({ length: BARRAS_MEDIDOR }, (_, i) => {
        const cheio = Math.min(1, Math.max(0, n - i));
        return (
          <span
            key={i}
            data-acesa={cheio > 0 ? 'sim' : 'nao'}
            className="h-full w-1 origin-bottom rounded-full bg-brand motion-safe:transition-transform motion-safe:duration-100 motion-reduce:transform-none!"
            style={{ transform: `scaleY(${0.25 + 0.75 * cheio})`, opacity: cheio > 0 ? 1 : 0.35 }}
          />
        );
      })}
    </span>
  );
}

const OCUPADO: ReadonlyArray<EtapaTranscricao['etapa']> = ['enviando', 'na_fila', 'transcrevendo'];

export function BotaoMicrofone({ etapa, nivel = 0, aoGravar, aoParar, aoCancelar }: BotaoMicrofoneProps) {
  if (etapa.etapa === 'gravando') {
    return (
      <>
        <MedidorNivel nivel={nivel} />
        <Botao variante="primario" onClick={aoParar} aria-label="Parar gravação e transcrever">
          <Square className="h-3.5 w-3.5" />
          <span>Parar</span>
        </Botao>
        {aoCancelar && (
          <Botao variante="fantasma" onClick={aoCancelar} aria-label="Cancelar gravação sem enviar" title="Cancelar (Esc)">
            <X className="h-3.5 w-3.5" />
            <span>Cancelar</span>
          </Botao>
        )}
      </>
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
  if (etapa.etapa === 'gravando') {
    const restam = segundosRestantesParaAviso(etapa.segundos);
    if (restam !== null) {
      // A-2: o corte deixa de ser seco; texto e cor de alerta nos últimos 15 s.
      return (
        <p role="status" aria-live="polite" data-aviso-limite className="w-fit rounded-md bg-warning-bg px-2 py-0.5 text-xs text-warning-ink">
          {`Faltam ${restam} s. A gravação para sozinha em ${formatarTempo(LIMITE_SEGUNDOS_AUDIO)}.`}
        </p>
      );
    }
  }
  const frase =
    etapa.etapa === 'gravando'
      ? `Gravando ${formatarTempo(etapa.segundos)} de ${formatarTempo(LIMITE_SEGUNDOS_AUDIO)}. Esc descarta.`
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
