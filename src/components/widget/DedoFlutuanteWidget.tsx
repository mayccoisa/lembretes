import { Check, CircleAlert, LoaderCircle, Mic } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';
import type { EtapaTranscricao } from '../../contracts/transcricao';
import { MS_CLIQUE_LONGO, proximoGesto, type EfeitoGesto, type EventoGesto, type EstadoGesto } from '../../contracts/vozRapida';
import type { TomBotaoAtalho } from '../../hooks/usePreferencias';
import { IconeLacinhoDiscreto } from '../arte/IconeLacinhoDiscreto';
import { LogoLembretes } from '../arte/LogoLembretes';
import { LARGURA_BARRINHA, pilulaDaBarrinha, rotuloTotalBarrinha, type AparenciaAtalho } from '../../contracts/pilulaBarrinha';
import { coresBolinhaVidro, type Rgb } from '../../theme/corAdaptativa';

/** Voz sem abrir o mural (Fatia 4): o dedo grava no clique longo e mostra o estado. */
export interface VozNoDedo {
  etapa: EtapaTranscricao;
  /** Nível da voz de 0 a 1 enquanto grava. */
  nivel: number;
  /** Aviso curto: sem conta liberada, atalho ocupado, erro da transcrição. */
  aviso: string | null;
  rotuloAtalho: string;
  aoComecar: () => void;
  aoTerminar: () => void;
}

const BARRAS_NIVEL = 4;

/** Barras do nível na cor do traço do dedo: contrastam com o fundo como o lacinho. */
function NivelNoDedo({ nivel, cor }: { nivel: number; cor: string }) {
  const n = Math.min(1, Math.max(0, nivel)) * BARRAS_NIVEL;
  return (
    <span aria-hidden="true" data-nivel-dedo className="flex h-4 items-end gap-0.5">
      {Array.from({ length: BARRAS_NIVEL }, (_, i) => {
        const cheio = Math.min(1, Math.max(0, n - i));
        return (
          <span
            key={i}
            className="h-full w-1 origin-bottom rounded-full motion-safe:transition-transform motion-safe:duration-100"
            style={{ backgroundColor: cor, transform: `scaleY(${0.25 + 0.75 * cheio})` }}
          />
        );
      })}
    </span>
  );
}

function textoDaVoz(voz: VozNoDedo): string | null {
  switch (voz.etapa.etapa) {
    case 'gravando':
      return `Gravando ${voz.etapa.segundos}s. Solte ou aperte ${voz.rotuloAtalho} para parar`;
    case 'enviando':
      return 'Enviando o áudio';
    case 'na_fila':
    case 'transcrevendo':
      return 'Transcrevendo o áudio';
    case 'pronto':
      return 'Laço criado com o texto';
    default:
      return voz.aviso;
  }
}

interface DedoFlutuanteWidgetProps {
  modoJanelaNativa: boolean;
  tom: TomBotaoAtalho;
  /** Barrinha (padrão) ou o círculo antigo. */
  aparencia?: AparenciaAtalho;
  /** Clique na pílula da barrinha: abre a lista de hoje. */
  aoAbrirHoje?: () => void;
  totalAtivos: number;
  /** Lacos de hoje somados aos vencidos, sem duplicata: e o numero da insignia. */
  quantidadePendentes: number;
  /** Quantos ja passaram do horario: pinta a insignia de vermelho. */
  quantidadeVencidos: number;
  posicaoPreview?: { x: number; y: number };
  aoMoverPreview?: (x: number, y: number) => void;
  aoAbrirLembrancas: () => void;
  aoMenuContexto?: () => void;
  aoIniciarArrasteNativo: () => Promise<void>;
  /** Cor lida atras da bolinha (Windows nativo). Com ela a bolinha vira Vidro; sem ela usa o tom fixo. */
  corFundoTela?: Rgb | null;
  /** Sem voz, o clique longo continua sendo clique. */
  voz?: VozNoDedo;
}

/**
 * Bolinha flutuante de 40px com o lacinho monoline no centro, no estilo Vidro:
 * com a cor lida atras dela, fica um passo mais clara ou mais escura que a tela e o lacinho contrasta.
 * Borda fina no lugar de sombra, para ler em qualquer papel de parede sem halo.
 * Estado por fundo: hover escurece, clique aperta, arraste cresce um pouco.
 * Insignia numerica no canto: vermelha quando ha laco vencido, neutra quando so ha laco do dia.
 * Clique esquerdo abre ou recolhe o mural; arrastar move; clique direito abre as opcoes.
 */
export function DedoFlutuanteWidget({
  modoJanelaNativa,
  tom,
  aparencia = 'barrinha',
  aoAbrirHoje,
  totalAtivos,
  quantidadePendentes,
  quantidadeVencidos,
  posicaoPreview = { x: 24, y: 120 },
  aoMoverPreview,
  aoAbrirLembrancas,
  aoMenuContexto,
  aoIniciarArrasteNativo,
  corFundoTela = null,
  voz,
}: DedoFlutuanteWidgetProps) {
  const [arrastando, setArrastando] = useState(false);
  const [pressionado, setPressionado] = useState(false);
  const [sobre, setSobre] = useState(false);
  const gestoRef = useRef<EstadoGesto>('ocioso');
  const temporizadorRef = useRef<number | null>(null);
  const capturaRef = useRef<{ alvo: HTMLDivElement; id: number } | null>(null);

  const limparTemporizador = () => {
    if (temporizadorRef.current !== null) window.clearTimeout(temporizadorRef.current);
    temporizadorRef.current = null;
  };

  // Aplica o evento à máquina do gesto e devolve o efeito; a gravação começa e termina aqui.
  const despachar = (evento: EventoGesto): EfeitoGesto => {
    const { estado, efeito } = proximoGesto(gestoRef.current, evento);
    gestoRef.current = estado;
    if (efeito === 'iniciar_gravacao') {
      setPressionado(false);
      const captura = capturaRef.current;
      // Segurar no modo nativo também prende o ponteiro: soltar fora da bolinha ainda para.
      if (captura && modoJanelaNativa) {
        try {
          captura.alvo.setPointerCapture(captura.id);
        } catch {
          // Ponteiro já solto: o soltar chega pelo caminho normal.
        }
      }
      voz?.aoComecar();
    }
    if (efeito === 'parar_gravacao') voz?.aoTerminar();
    if (efeito !== null) limparTemporizador();
    return efeito;
  };

  useEffect(() => limparTemporizador, []);
  const pontoInicialRef = useRef<{
    clientX: number;
    clientY: number;
    origX: number;
    origY: number;
  } | null>(null);
  const virouArrasteRef = useRef(false);

  const aoPressionar = (ev: PointerEvent<HTMLDivElement>) => {
    if (ev.button !== 0) return;
    virouArrasteRef.current = false;
    setPressionado(true);
    despachar({ tipo: 'pressionar' });
    capturaRef.current = { alvo: ev.currentTarget, id: ev.pointerId };
    limparTemporizador();
    if (voz) temporizadorRef.current = window.setTimeout(() => despachar({ tipo: 'segurou' }), MS_CLIQUE_LONGO);
    pontoInicialRef.current = {
      clientX: ev.clientX,
      clientY: ev.clientY,
      origX: posicaoPreview.x,
      origY: posicaoPreview.y,
    };
    if (!modoJanelaNativa) {
      ev.currentTarget.setPointerCapture(ev.pointerId);
    }
  };

  const aoMover = (ev: PointerEvent<HTMLDivElement>) => {
    const ini = pontoInicialRef.current;
    if (!ini) return;

    const dx = ev.clientX - ini.clientX;
    const dy = ev.clientY - ini.clientY;
    const distancia = Math.hypot(dx, dy);

    if (gestoRef.current === 'segurando') return;
    if (despachar({ tipo: 'mover', distancia }) === 'arrastar' && !virouArrasteRef.current) {
      virouArrasteRef.current = true;
      setArrastando(true);
      setPressionado(false);
      if (modoJanelaNativa) {
        pontoInicialRef.current = null;
        void aoIniciarArrasteNativo().finally(() => setArrastando(false));
        return;
      }
    }

    if (virouArrasteRef.current && !modoJanelaNativa && aoMoverPreview) {
      const maxX = Math.max(12, window.innerWidth - 52);
      const maxY = Math.max(12, window.innerHeight - 52);
      const novoX = Math.min(maxX, Math.max(8, ini.origX + dx));
      const novoY = Math.min(maxY, Math.max(8, ini.origY + dy));
      aoMoverPreview(novoX, novoY);
    }
  };

  const aoSoltar = (ev: PointerEvent<HTMLDivElement>) => {
    if (ev.button !== 0) return;
    pontoInicialRef.current = null;
    virouArrasteRef.current = false;
    capturaRef.current = null;
    setArrastando(false);
    setPressionado(false);

    if (despachar({ tipo: 'soltar' }) === 'clique') {
      aoAbrirLembrancas();
    }
  };

  const aoCancelarPonteiro = () => {
    pontoInicialRef.current = null;
    capturaRef.current = null;
    setPressionado(false);
    despachar({ tipo: 'cancelar' });
    limparTemporizador();
  };

  const aoClicarDireito = (ev: MouseEvent<HTMLDivElement>) => {
    ev.preventDefault();
    if (aoMenuContexto) {
      aoMenuContexto();
    }
  };

  const temVencido = quantidadeVencidos > 0;
  const temPendente = quantidadePendentes > 0;
  const textoInsignia = quantidadePendentes > 9 ? '9+' : String(quantidadePendentes);

  const partesDica = [`Lembretes · ${totalAtivos} ${totalAtivos === 1 ? 'ativo' : 'ativos'}`];
  if (temVencido) {
    partesDica.push(`${quantidadeVencidos} ${quantidadeVencidos === 1 ? 'vencido' : 'vencidos'}`);
  } else if (temPendente) {
    partesDica.push(`${quantidadePendentes} para hoje`);
  }
  const gestoVoz = voz ? `, segure para gravar (${voz.rotuloAtalho})` : '';
  const dicaBase = `${partesDica.join(' · ')}. Clique para abrir, arraste para mover${gestoVoz}, botão direito para opções`;
  const estadoVoz = voz ? textoDaVoz(voz) : null;
  const dica = estadoVoz ? `${estadoVoz}. ${dicaBase}` : dicaBase;
  const etapaVoz = voz?.etapa.etapa ?? 'parado';
  const gravando = etapaVoz === 'gravando';

  const vidro = corFundoTela ? coresBolinhaVidro(corFundoTela, sobre || arrastando || gravando) : null;
  const fundo = vidro
    ? vidro.fundo
    : sobre || arrastando || gravando
      ? `var(--atalho-${tom}-bg-hover)`
      : `var(--atalho-${tom}-bg)`;
  const borda = vidro ? vidro.borda : `var(--atalho-${tom}-borda)`;
  const traco = vidro ? vidro.traco : `var(--atalho-${tom}-traco)`;
  const insigniaHojeBg = vidro ? vidro.insigniaHojeBg : 'var(--atalho-insignia-hoje-bg)';
  const insigniaHojeTexto = vidro ? vidro.insigniaHojeTexto : 'var(--atalho-insignia-hoje-texto)';
  const foco = vidro ? vidro.traco : 'var(--atalho-foco)';
  const escala = arrastando || gravando ? 'scale-105' : pressionado ? 'scale-95' : 'scale-100';

  let miolo = <IconeLacinhoDiscreto tamanho={20} corTracoCss={traco} />;
  if (voz && gravando) miolo = <NivelNoDedo nivel={voz.nivel} cor={traco} />;
  else if (etapaVoz === 'enviando' || etapaVoz === 'na_fila' || etapaVoz === 'transcrevendo')
    miolo = <LoaderCircle aria-hidden="true" className="h-4 w-4 motion-safe:animate-spin" style={{ color: traco }} />;
  else if (etapaVoz === 'pronto') miolo = <Check aria-hidden="true" className="h-4 w-4" style={{ color: traco }} />;
  else if (voz?.aviso || etapaVoz === 'erro')
    miolo = <CircleAlert aria-hidden="true" className="h-4 w-4" style={{ color: traco }} />;

  const gestosLogo = {
    onPointerDown: aoPressionar,
    onPointerMove: aoMover,
    onPointerUp: aoSoltar,
    onPointerCancel: aoCancelarPonteiro,
    onPointerEnter: () => setSobre(true),
    onPointerLeave: () => {
      setSobre(false);
      setPressionado(false);
    },
    role: 'button' as const,
    tabIndex: 0,
    onKeyDown: (ev: KeyboardEvent<HTMLDivElement>) => {
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        aoAbrirLembrancas();
      }
    },
    'aria-label': dica,
    title: dica,
  };

  if (aparencia === 'barrinha') {
    const pilula = pilulaDaBarrinha(quantidadePendentes, quantidadeVencidos);
    const estiloPilula =
      pilula.tom === 'atrasados'
        ? { backgroundColor: 'var(--logo-ladrilho)', color: 'var(--text-on-accent)' }
        : pilula.tom === 'hoje'
          ? { backgroundColor: 'var(--brand-soft)', color: 'var(--pilula-hoje-texto)' }
          : { backgroundColor: 'var(--bg-subtle)', color: 'var(--text-muted)' };
    const ocupadoVoz = etapaVoz === 'enviando' || etapaVoz === 'na_fila' || etapaVoz === 'transcrevendo';
    const rotuloPilula = pilula.numero === null ? 'Nada para hoje' : `${pilula.numero} ${pilula.texto}. Abrir a lista de hoje`;
    const barrinha = (
      <div
        onContextMenu={aoClicarDireito}
        className="flex h-11 items-center gap-1.5 rounded-[14px] border border-border-subtle bg-panel pl-1 pr-1.5 text-ink select-none"
        style={{ width: LARGURA_BARRINHA, boxShadow: 'var(--shadow-barrinha)' }}
      >
        <span
          data-tauri-drag-region
          aria-hidden="true"
          title="Arraste para mover"
          onPointerDown={(ev) => {
            if (ev.button !== 0 || !modoJanelaNativa) return;
            setArrastando(true);
            void aoIniciarArrasteNativo().finally(() => setArrastando(false));
          }}
          className={`grid h-8 w-[18px] shrink-0 place-items-center rounded-lg text-ink-muted hover:bg-subtle ${arrastando ? 'cursor-grabbing' : 'cursor-grab'}`}
        >
          <svg width="8" height="14" viewBox="0 0 8 14" fill="currentColor" className="pointer-events-none">
            <circle cx="2" cy="2" r="1.3" /><circle cx="6" cy="2" r="1.3" />
            <circle cx="2" cy="7" r="1.3" /><circle cx="6" cy="7" r="1.3" />
            <circle cx="2" cy="12" r="1.3" /><circle cx="6" cy="12" r="1.3" />
          </svg>
        </span>
        <div
          {...gestosLogo}
          className={`grid h-8 w-8 shrink-0 place-items-center rounded-[9px] transition-transform duration-150 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 ${escala} ${arrastando ? 'cursor-grabbing' : 'cursor-pointer'}`}
          style={{ outlineColor: 'var(--logo-ladrilho)', backgroundColor: gravando ? 'var(--logo-ladrilho)' : undefined }}
        >
          {gravando ? (
            <Mic aria-hidden="true" className="h-4 w-4" style={{ color: 'var(--text-on-accent)' }} />
          ) : ocupadoVoz ? (
            <LoaderCircle aria-hidden="true" className="h-4 w-4 text-brand-texto motion-safe:animate-spin" />
          ) : etapaVoz === 'pronto' ? (
            <Check aria-hidden="true" className="h-4 w-4 text-brand-texto" />
          ) : voz?.aviso || etapaVoz === 'erro' ? (
            <CircleAlert aria-hidden="true" className="h-4 w-4 text-brand-texto" />
          ) : (
            <LogoLembretes tamanho={28} />
          )}
        </div>
        {voz && gravando && voz.etapa.etapa === 'gravando' ? (
          <div className="flex min-w-0 flex-1 items-center gap-2 pl-1">
            <NivelNoDedo nivel={voz.nivel} cor="var(--logo-ladrilho)" />
            <span className="ml-auto pr-1.5 text-[13px] font-medium tabular-nums" style={{ color: 'var(--pilula-hoje-texto)' }}>
              {`0:${String(voz.etapa.segundos).padStart(2, '0')}`}
            </span>
          </div>
        ) : (
          <>
            <span aria-hidden="true" className="h-5 w-px shrink-0 bg-[var(--border-subtle)]" />
            <button
              type="button"
              onClick={aoAbrirHoje}
              aria-label={rotuloPilula}
              title={rotuloPilula}
              style={estiloPilula}
              className="inline-flex h-7 min-w-0 items-center gap-[5px] rounded-[9px] px-2.5 text-[13px] font-medium whitespace-nowrap transition-transform duration-150 active:scale-[0.96]"
            >
              {pilula.numero !== null && <span className="shrink-0 font-semibold tabular-nums">{pilula.numero}</span>}
              <span className="truncate">{pilula.texto}</span>
            </button>
            <span
              title={rotuloTotalBarrinha(totalAtivos)}
              className="inline-flex shrink-0 items-center px-1.5 text-[13px] font-semibold tabular-nums whitespace-nowrap text-ink"
            >
              <span aria-hidden="true">{totalAtivos}</span>
              <span className="sr-only">{rotuloTotalBarrinha(totalAtivos)}</span>
            </span>
          </>
        )}
        {voz && (
          <span role="status" aria-live="polite" className="sr-only">
            {estadoVoz ?? ''}
          </span>
        )}
      </div>
    );
    if (modoJanelaNativa) {
      return <div className="flex h-screen w-screen items-center justify-center overflow-hidden bg-transparent">{barrinha}</div>;
    }
    return (
      <div style={{ left: `${posicaoPreview.x}px`, top: `${posicaoPreview.y}px` }} className="fixed z-40">
        {barrinha}
      </div>
    );
  }

  const circulo = (
    <div className="relative h-10 w-10">
      <div
        onPointerDown={aoPressionar}
        onPointerMove={aoMover}
        onPointerUp={aoSoltar}
        onPointerCancel={aoCancelarPonteiro}
        onPointerEnter={() => setSobre(true)}
        onPointerLeave={() => {
          setSobre(false);
          setPressionado(false);
        }}
        onContextMenu={aoClicarDireito}
        role="button"
        tabIndex={0}
        onKeyDown={(ev) => {
          if (ev.key === 'Enter' || ev.key === ' ') {
            ev.preventDefault();
            aoAbrirLembrancas();
          }
        }}
        aria-label={dica}
        title={dica}
        style={{
          backgroundColor: fundo,
          borderColor: borda,
          outlineColor: foco,
        }}
        className={`flex h-10 w-10 items-center justify-center rounded-full border select-none transition-[transform,background-color,border-color] duration-300 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 ${escala} ${
          arrastando ? 'cursor-grabbing' : 'cursor-pointer'
        }`}
      >
        {miolo}
      </div>

      {voz && (
        <span role="status" aria-live="polite" className="sr-only">
          {estadoVoz ?? ''}
        </span>
      )}

      {temPendente && (
        <span
          aria-hidden="true"
          style={{
            backgroundColor: temVencido
              ? 'var(--atalho-insignia-alerta-bg)'
              : insigniaHojeBg,
            color: temVencido
              ? 'var(--atalho-insignia-alerta-texto)'
              : insigniaHojeTexto,
          }}
          className="pointer-events-none absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] leading-none font-semibold tabular-nums"
        >
          {textoInsignia}
        </span>
      )}
    </div>
  );

  if (modoJanelaNativa) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-transparent overflow-hidden">
        {circulo}
      </div>
    );
  }

  return (
    <div
      style={{
        left: `${posicaoPreview.x}px`,
        top: `${posicaoPreview.y}px`,
      }}
      className="fixed z-40"
    >
      {circulo}
    </div>
  );
}
