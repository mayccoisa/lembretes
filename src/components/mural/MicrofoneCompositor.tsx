import { AlertCircle, Clock, Mic, MicOff, RotateCcw, Square, X } from 'lucide-react';
import {
  formatarTempo,
  LIMITE_SEGUNDOS_AUDIO,
  segundosRestantesParaAviso,
  type EtapaTranscricao,
} from '../../contracts/transcricao';
import type { CotaVoz } from '../../contracts/planoVoz';
import { fraseCotaDoMes, fraseCotaEsgotadaDoMes } from '../../contracts/cotaDoMes';
import { Botao } from '../ui/Botao';
import { OndaVoz } from './OndaVoz';
import './painelVoz.css';

/** Etapas em que o painel de voz ocupa o lugar do campo de texto. */
export const ETAPAS_PAINEL_VOZ: ReadonlyArray<EtapaTranscricao['etapa']> = [
  'gravando',
  'enviando',
  'na_fila',
  'transcrevendo',
  'erro',
];

const OCUPADO: ReadonlyArray<EtapaTranscricao['etapa']> = ['gravando', 'enviando', 'na_fila', 'transcrevendo'];

/** Alturas fixas: o compositor não pula de uma etapa para outra. */
export const ALTURA_PAINEL_PC = 'painel-voz-pc';
export const ALTURA_PAINEL_CELULAR = 'painel-voz-celular';

export { MedidorNivel, OndaVoz } from './OndaVoz';
interface BotaoMicrofoneProps {
  etapa: EtapaTranscricao;
  /** Mantidos por compatibilidade: gravando, os controles moram no painel de voz. */
  nivel?: number;
  aoGravar: () => void;
  aoParar?: () => void;
  aoCancelar?: () => void;
  /** Esgotada, o botão desativa. */
  cota?: CotaVoz | null;
}

/** Botão Ditar do rodapé do compositor. Some enquanto o painel de voz tem os controles. */
export function BotaoMicrofone({ etapa, aoGravar, cota }: BotaoMicrofoneProps) {
  if (etapa.etapa === 'gravando') return null;
  const esgotada = Boolean(cota?.esgotada);
  return (
    <Botao
      variante="fantasma"
      onClick={aoGravar}
      disabled={esgotada || OCUPADO.includes(etapa.etapa)}
      title={esgotada ? fraseCotaEsgotadaDoMes(new Date()) : 'Gravar até 2 minutos e transcrever'}
      aria-label="Gravar áudio para transcrever"
    >
      {esgotada ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
      <span>Ditar</span>
    </Botao>
  );
}

/** Contador do plano gratuito no rodapé do compositor; no ilimitado não aparece. */
export function CotaRodape({ cota, agora = new Date() }: { cota?: CotaVoz | null; agora?: Date }) {
  const frase = cota && !cota.esgotada ? fraseCotaDoMes(cota, agora) : null;
  if (!frase) return null;
  return (
    <span data-cota-voz className="ml-auto px-1 text-xs text-ink-muted celular:w-full celular:text-center">
      {frase}
    </span>
  );
}

interface StatusTranscricaoProps {
  etapa: EtapaTranscricao;
  aoTentarDeNovo: () => void;
  /** Cancelar a gravação, a fila ou a transcrição. */
  aoDispensar: () => void;
  aoParar?: () => void;
  nivel?: number;
  celular?: boolean;
  /** Cota esgotada com o microfone parado: a linha diz quando as gravações voltam. */
  cota?: CotaVoz | null;
  agora?: Date;
}

function Trilho({ fracao, aviso = false, indeterminado = false }: { fracao?: number; aviso?: boolean; indeterminado?: boolean }) {
  return (
    <span aria-hidden="true" className="voz-trilho">
      {indeterminado ? (
        <b className="trilho-indeterminado absolute inset-y-0 w-1/3 rounded-sm bg-brand" />
      ) : (
        <b
          data-trilho-aviso={aviso ? 'sim' : 'nao'}
          className={`absolute inset-y-0 left-0 rounded-sm ${aviso ? 'bg-warning-ink' : 'bg-brand'}`}
          style={{ width: `${Math.round(Math.min(1, Math.max(0, fracao ?? 0)) * 100)}%` }}
        />
      )}
    </span>
  );
}

/**
 * Painel de voz do compositor: ocupa o lugar do campo de texto enquanto a voz está ativa, com a
 * mesma altura em todas as etapas. Parado, mostra só a linha de cota esgotada; pronto, a frase
 * de revisão abaixo do campo.
 */
export function StatusTranscricao({
  etapa,
  aoTentarDeNovo,
  aoDispensar,
  aoParar,
  nivel = 0,
  celular = false,
  cota,
  agora = new Date(),
}: StatusTranscricaoProps) {
  if (etapa.etapa === 'parado') {
    if (!cota?.esgotada) return null;
    return (
      <p data-cota-esgotada className="flex items-center gap-1.5 px-1 text-xs text-ink-muted">
        <MicOff aria-hidden="true" className="h-3.5 w-3.5 flex-none" />
        <span>{fraseCotaEsgotadaDoMes(agora)}</span>
      </p>
    );
  }
  if (etapa.etapa === 'pronto') {
    return (
      <p role="status" aria-live="polite" className="px-1 text-xs text-ink-muted">
        Texto transcrito. Revise antes de amarrar.
      </p>
    );
  }

  const altura = celular ? ALTURA_PAINEL_CELULAR : ALTURA_PAINEL_PC;
  const caixa = `flex ${altura} w-full flex-col rounded-xl bg-elevated ${
    celular ? 'items-center justify-center gap-3 px-4 py-4' : 'justify-between px-3.5 pb-2.5 pt-3'
  }`;
  const tamTempo = celular ? 'voz-tempo-grande' : 'text-xl';
  const ondaBarras = celular ? 56 : 44;
  const ondaAltura = celular ? 44 : 32;
  const tamBotao = celular ? 'amplo' : 'padrao';

  const cancelar = (
    <Botao
      variante={celular ? 'suave' : 'fantasma'}
      tamanho={tamBotao}
      onClick={aoDispensar}
      aria-label={etapa.etapa === 'gravando' ? 'Cancelar gravação sem enviar' : 'Cancelar e descartar o áudio'}
      title="Cancelar (Esc)"
    >
      {!celular && <X className="h-3.5 w-3.5" />}
      <span>Cancelar</span>
      {!celular && etapa.etapa === 'gravando' && (
        <kbd className="rounded border border-border-subtle bg-elevated px-1 text-ink-muted">Esc</kbd>
      )}
    </Botao>
  );

  if (etapa.etapa === 'erro') {
    const tentar = etapa.podeRepetir ? (
      <Botao variante="suave" tamanho={tamBotao} onClick={aoTentarDeNovo}>
        <RotateCcw className="h-3.5 w-3.5" />
        <span>Tentar de novo</span>
      </Botao>
    ) : null;
    return (
      <div data-painel-voz="erro" className={celular ? 'flex flex-col gap-2.5' : undefined}>
        <div role="alert" className={`${caixa} ${celular ? '' : 'justify-center'}`}>
          <div className={`flex w-full items-center gap-3 ${celular ? 'flex-col text-center' : ''}`}>
            <AlertCircle aria-hidden="true" className="h-5 w-5 flex-none text-danger" />
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-sm font-semibold text-ink">Não deu para transcrever</span>
              <span className="text-xs text-ink-secondary">{etapa.mensagem}</span>
            </span>
            {!celular && tentar}
          </div>
        </div>
        {celular && tentar && <div className="grid">{tentar}</div>}
      </div>
    );
  }

  if (etapa.etapa === 'gravando') {
    const restam = segundosRestantesParaAviso(etapa.segundos);
    const aviso = restam !== null;
    const parar = (
      <Botao variante="primario" tamanho={tamBotao} onClick={aoParar} aria-label="Parar gravação e transcrever">
        <Square className="h-3.5 w-3.5" />
        <span>Parar e transcrever</span>
      </Botao>
    );
    const tempo = (
      <span className={`flex flex-none items-baseline gap-2 ${celular ? '' : 'items-center'}`}>
        {!celular && <span className="h-2 w-2 flex-none rounded-full bg-brand" />}
        <span
          data-tempo-aviso={aviso ? 'sim' : 'nao'}
          className={`font-semibold tabular-nums tracking-tight ${tamTempo} ${aviso ? 'text-warning-ink' : 'text-ink'}`}
        >
          {formatarTempo(etapa.segundos)}
        </span>
        <span className={`${celular ? 'text-sm' : 'text-xs'} text-ink-muted`}>
          de {formatarTempo(LIMITE_SEGUNDOS_AUDIO)}
        </span>
      </span>
    );
    const frase = aviso
      ? `Faltam ${restam} s. A gravação para sozinha em ${formatarTempo(LIMITE_SEGUNDOS_AUDIO)}.`
      : `Gravando ${formatarTempo(etapa.segundos)} de ${formatarTempo(LIMITE_SEGUNDOS_AUDIO)}. Esc descarta.`;
    const lido = (
      <span role="status" aria-live="polite" data-aviso-limite={aviso ? '' : undefined} className="sr-only">
        {frase}
      </span>
    );
    const fracao = etapa.segundos / LIMITE_SEGUNDOS_AUDIO;
    if (celular) {
      return (
        <div data-painel-voz="gravando" className="flex flex-col gap-2.5">
          <div className={caixa}>
            {lido}
            <span className="flex items-center gap-2 text-xs font-medium text-brand-texto">
              <span className="h-2 w-2 rounded-full bg-brand" />
              Gravando
            </span>
            {tempo}
            <OndaVoz barras={ondaBarras} altura={ondaAltura} nivel={nivel} className="w-full justify-center" />
            <Trilho fracao={fracao} aviso={aviso} />
          </div>
          <div className="grid grid-cols-[auto_1fr] gap-2.5">
            {cancelar}
            {parar}
          </div>
        </div>
      );
    }
    return (
      <div data-painel-voz="gravando" className={caixa}>
        {lido}
        <div className="flex items-center gap-3.5">
          {tempo}
          <OndaVoz barras={ondaBarras} altura={ondaAltura} nivel={nivel} className="flex-1" />
          {cancelar}
          {parar}
        </div>
        <Trilho fracao={fracao} aviso={aviso} />
      </div>
    );
  }

  // enviando, na fila ou transcrevendo: o miolo troca, a caixa fica.
  const transcrevendo = etapa.etapa === 'transcrevendo';
  const gravados = etapa.etapa === 'na_fila' && etapa.segundos !== undefined ? ` · ${formatarTempo(etapa.segundos)} gravados` : '';
  const titulo = transcrevendo ? 'Transcrevendo' : etapa.etapa === 'enviando' ? 'Enviando o áudio' : `Na fila${gravados}`;
  const apoio = transcrevendo
    ? null
    : etapa.etapa === 'na_fila'
      ? 'Se o transcritor estiver desligado, o texto chega quando ele ligar.'
      : 'O áudio está subindo para o transcritor.';
  return (
    <div data-painel-voz={etapa.etapa} className={celular ? 'flex flex-col gap-2.5' : undefined}>
      <div className={caixa}>
        <div className={`flex w-full items-center gap-3 ${celular ? 'flex-col text-center' : ''}`}>
          {!transcrevendo && <Clock aria-hidden="true" className="h-4 w-4 flex-none text-ink-muted" />}
          <span role="status" aria-live="polite" className={`flex min-w-0 flex-col gap-0.5 ${transcrevendo ? 'flex-none' : 'flex-1'}`}>
            <span className="text-sm font-semibold text-ink">{titulo}</span>
            {apoio && <span className="text-xs text-ink-secondary">{apoio}</span>}
          </span>
          {transcrevendo && <OndaVoz barras={ondaBarras} altura={ondaAltura} congelada className={celular ? 'w-full justify-center' : 'w-full flex-1'} />}
          {!celular && cancelar}
        </div>
        <Trilho indeterminado />
      </div>
      {celular && <div className="grid">{cancelar}</div>}
    </div>
  );
}
