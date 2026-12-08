import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FileClock, Pause, Play, RotateCcw, Trash2, X } from 'lucide-react';
import type { NovoLacoInput } from '../../contracts/laco';
import {
  formatarDuracao,
  haQuantoTempo,
  rascunhoTemConteudo,
  resumoRascunho,
  type AudioRascunho,
  type Rascunho,
} from '../../contracts/rascunho';
import {
  apagarRascunho,
  dispensarAvisoRascunhos,
  entregarAudioAoLaco,
  guardarRascunho,
  useRascunhos,
} from '../../hooks/useRascunhos';
import type { OpcoesPararEAmarrar, ResultadoSegundoPlano } from '../../hooks/useTranscricao';
import { Botao } from '../ui/Botao';
import { Chip } from '../ui/Chip';

/**
 * Rascunhos de lembrete no compositor (item 4). Carregado sob demanda: o chip, a lista, o player,
 * o aviso e as ações que falam com a loja de rascunhos ficam todos fora do boot.
 */

export { guardarRascunho };

/** Depois de amarrar um rascunho reaberto: ele sai da lista; com áudio ainda sem texto, o áudio vai para a fila antes. */
export async function aposAmarrar(rascunhoId: string, lacoId: string | void, audio: AudioRascunho | null): Promise<void> {
  if (audio && typeof lacoId === 'string' && !(await entregarAudioAoLaco(lacoId, audio))) return;
  await apagarRascunho(rascunhoId);
}

interface VozEmSegundoPlano {
  pararEAmarrar: (opcoes: OpcoesPararEAmarrar) => Promise<ResultadoSegundoPlano>;
  campos: NovoLacoInput;
  /** Rascunho reaberto no compositor, se houver. */
  rascunhoId: string | null;
  audioAnterior: AudioRascunho | null;
  amarrar: () => Promise<string | void>;
}

/**
 * "Parar e transcrever" com o compositor já livre (item 5). Antes de limpar a tela o que estava
 * escrito vai para um rascunho oculto (regra 6); o áudio entra nele assim que fica pronto. Deu
 * certo, o rascunho some; o envio falhou, ele aparece na lista com o áudio para tentar depois.
 */
export async function vozEmSegundoPlano(voz: VozEmSegundoPlano): Promise<void> {
  const { campos } = voz;
  const guardado = guardarRascunho({ id: voz.rascunhoId, campos, audio: voz.audioAnterior, oculto: true }).catch(() => null);
  const resultado = await voz.pararEAmarrar({
    amarrar: voz.amarrar,
    aoAudio: (audio) => {
      void guardado.then((r) => r && guardarRascunho({ id: r.id, campos, audio, oculto: true }).catch(() => undefined));
    },
  });
  const oculto = await guardado;
  if (resultado.amarrado) {
    if (oculto) await apagarRascunho(oculto.id).catch(() => undefined);
    return;
  }
  const audio = resultado.audio ?? voz.audioAnterior;
  if (rascunhoTemConteudo(campos, audio)) await guardarRascunho({ id: oculto?.id, campos, audio });
  else if (oculto) await apagarRascunho(oculto.id);
}

function BotaoApagarRascunho({ aoApagar }: { aoApagar: () => void }) {
  const [armado, setArmado] = useState(false);
  useEffect(() => {
    if (!armado) return;
    const t = setTimeout(() => setArmado(false), 4000);
    return () => clearTimeout(t);
  }, [armado]);
  return armado ? (
    <Botao variante="perigo" aria-label="Confirmar: apagar rascunho" title="Toque de novo para apagar" onClick={aoApagar} onBlur={() => setArmado(false)} autoFocus>
      <Trash2 className="h-3.5 w-3.5" />
      <span>Apagar?</span>
    </Botao>
  ) : (
    <Botao variante="fantasma" apenasIcone aria-label="Apagar rascunho" title="Apagar" onClick={() => setArmado(true)}>
      <Trash2 className="h-3.5 w-3.5" />
    </Botao>
  );
}

function ListaRascunhos({ lista, aoAbrir }: { lista: Rascunho[]; aoAbrir: (r: Rascunho) => void }) {
  const agora = new Date();
  return (
    <ul className="flex max-h-[60vh] flex-col gap-1 overflow-y-auto">
      {lista.map((r) => (
        <li key={r.id} className="flex items-center gap-1">
          <Botao variante="fantasma" className="min-w-0 flex-1 justify-start text-left" onClick={() => aoAbrir(r)}>
            {r.audio && (
              <span className="flex shrink-0 items-center gap-1 text-ink-secondary">
                <Play aria-label="Com áudio" className="h-3.5 w-3.5" />
                <span className="tabular-nums">{formatarDuracao(r.audio.segundos)}</span>
              </span>
            )}
            <span className="min-w-0 flex-1 truncate text-ink">{resumoRascunho(r)}</span>
            <span className="shrink-0 text-ink-muted">{haQuantoTempo(r.atualizadoEm, agora)}</span>
          </Botao>
          <BotaoApagarRascunho aoApagar={() => void apagarRascunho(r.id)} />
        </li>
      ))}
    </ul>
  );
}

interface ChipRascunhosProps {
  celular: boolean;
  aoAbrir: (r: Rascunho) => void;
}

/** Chip "Rascunhos N" ao lado de "Amarrar um laço…"; some com N = 0. Abre popover no PC e folha de baixo no celular. */
export function ChipRascunhos({ celular, aoAbrir }: ChipRascunhosProps) {
  const { lista } = useRascunhos();
  const [aberto, setAberto] = useState(false);
  const [posicao, setPosicao] = useState<{ top: number; right: number } | null>(null);
  const chip = useRef<HTMLSpanElement>(null);
  const idTitulo = useId();

  useLayoutEffect(() => {
    if (!aberto || celular || !chip.current) return;
    const caixa = chip.current.getBoundingClientRect();
    setPosicao({ top: caixa.bottom + 8, right: Math.max(8, window.innerWidth - caixa.right) });
  }, [aberto, celular]);

  useEffect(() => {
    if (!aberto) return;
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAberto(false);
    };
    window.addEventListener('keydown', aoTeclar);
    return () => window.removeEventListener('keydown', aoTeclar);
  }, [aberto]);

  useEffect(() => {
    if (lista.length === 0) setAberto(false);
  }, [lista.length]);

  if (lista.length === 0) return null;

  const abrir = (r: Rascunho) => {
    setAberto(false);
    aoAbrir(r);
  };
  const titulo = (
    <h2 id={idTitulo} className="px-1 pb-2 text-sm font-semibold text-ink celular:text-base">
      Rascunhos
    </h2>
  );

  return (
    <>
      <span ref={chip} className="inline-flex shrink-0">
        <Chip aria-haspopup="dialog" aria-expanded={aberto} onClick={() => setAberto((a) => !a)}>
          <FileClock aria-hidden className="h-3.5 w-3.5" />
          <span>Rascunhos</span>
          <span className="tabular-nums font-semibold">{lista.length}</span>
        </Chip>
      </span>
      {aberto &&
        createPortal(
          celular ? (
            <div className="fixed inset-0 z-50 flex items-end bg-overlay" onClick={() => setAberto(false)}>
              <div
                role="dialog"
                aria-modal="true"
                aria-labelledby={idTitulo}
                className="w-full rounded-t-2xl bg-elevated px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-elevated"
                onClick={(e) => e.stopPropagation()}
              >
                {titulo}
                <ListaRascunhos lista={lista} aoAbrir={abrir} />
                <Botao variante="suave" tamanho="amplo" className="mt-3 w-full justify-center" onClick={() => setAberto(false)}>
                  Fechar
                </Botao>
              </div>
            </div>
          ) : (
            <div className="fixed inset-0 z-50" onClick={() => setAberto(false)}>
              <div
                role="dialog"
                aria-labelledby={idTitulo}
                style={posicao ? { top: posicao.top, right: posicao.right } : { visibility: 'hidden' }}
                className="absolute w-96 max-w-[calc(100vw-1rem)] rounded-xl border border-border-subtle bg-elevated p-2 shadow-elevated"
                onClick={(e) => e.stopPropagation()}
              >
                {titulo}
                <ListaRascunhos lista={lista} aoAbrir={abrir} />
              </div>
            </div>
          ),
          document.body,
        )}
    </>
  );
}

/** Aviso discreto: o 11º rascunho levou o mais antigo para a Entrada. */
export function AvisoRascunhos({ aoVer }: { aoVer?: () => void }) {
  const { aviso } = useRascunhos();
  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(dispensarAvisoRascunhos, 8000);
    return () => clearTimeout(t);
  }, [aviso]);
  if (!aviso) return null;
  return (
    <div
      role="status"
      style={{ boxShadow: 'var(--shadow-elevated)' }}
      className="fixed bottom-5 left-1/2 z-40 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-3 rounded-xl border border-border-strong bg-elevated px-4 py-2"
    >
      <span className="text-xs font-medium text-ink">{aviso}</span>
      {aoVer && (
        <Botao
          variante="suave"
          onClick={() => {
            dispensarAvisoRascunhos();
            aoVer();
          }}
        >
          Ver
        </Botao>
      )}
      <Botao variante="fantasma" apenasIcone aria-label="Fechar aviso" onClick={dispensarAvisoRascunhos}>
        <X className="h-3.5 w-3.5" />
      </Botao>
    </div>
  );
}

interface PlayerRascunhoProps {
  audio: AudioRascunho;
  /** Ausente sem conta ou sem transcritor: só dá para ouvir. */
  aoTranscrever?: () => void;
}

/** Player simples do áudio guardado no rascunho reaberto, com a opção de transcrever de novo. */
export function PlayerRascunho({ audio, aoTranscrever }: PlayerRascunhoProps) {
  const [tocando, setTocando] = useState(false);
  const elemento = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const url = URL.createObjectURL(audio.audio);
    const tocador = new Audio(url);
    tocador.onended = () => setTocando(false);
    tocador.onpause = () => setTocando(false);
    tocador.onplay = () => setTocando(true);
    elemento.current = tocador;
    return () => {
      tocador.pause();
      elemento.current = null;
      URL.revokeObjectURL(url);
    };
  }, [audio]);

  return (
    <div data-player-rascunho className="flex flex-wrap items-center gap-2 rounded-xl bg-elevated px-2 py-1.5">
      <Botao
        variante="suave"
        apenasIcone
        aria-label={tocando ? 'Pausar áudio' : 'Ouvir áudio'}
        onClick={() => {
          const tocador = elemento.current;
          if (!tocador) return;
          if (tocando) tocador.pause();
          else void tocador.play().catch(() => setTocando(false));
        }}
      >
        {tocando ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
      </Botao>
      <span className="min-w-0 flex-1 text-xs text-ink-secondary">
        Áudio guardado no rascunho · <span className="tabular-nums">{formatarDuracao(audio.segundos)}</span>
      </span>
      {aoTranscrever && (
        <Botao variante="suave" onClick={aoTranscrever}>
          <RotateCcw className="h-3.5 w-3.5" />
          <span>Transcrever de novo</span>
        </Botao>
      )}
    </div>
  );
}
