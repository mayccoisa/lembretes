import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Laco } from '../../contracts/laco';
import { decidirSoltura } from '../../contracts/pastas';

const MenuMoverPasta = lazy(() => import('./MenuMoverPasta').then((m) => ({ default: m.MenuMoverPasta })));
// Modo seleção fora do boot: só carrega no hover do PC ou com o modo ligado.
const SelecaoCartao = lazy(() => import('./SelecaoCartao'));

/** Limiar que separa clique de arrasto (O-6). */
const LIMIAR_ARRASTO_PX = 6;
const MARGEM_ROLAGEM_PX = 64;
const PASSO_ROLAGEM_PX = 14;
/** Segurar o cartão no celular por este tempo abre "Mover para pasta". */
const TOQUE_LONGO_MS = 450;
const TOLERANCIA_TOQUE_PX = 10;
const GRADE = 'grid grid-cols-1 gap-4 celular:grid-cols-2 celular:gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 items-start';
const SELETOR_INTERATIVO = 'button, a, input, textarea, select, label, [role="checkbox"], [contenteditable="true"]';

interface Destino {
  fixado: boolean;
  /** Cartão de referência; null quando o grupo está vazio. */
  alvoId: string | null;
  lado: 'antes' | 'depois';
}

interface MuralOrdenavelProps {
  fixados: Laco[];
  outros: Laco[];
  /** Só em "Minha ordem" (O-6): fora dele, cartões não arrastam nem respondem a Alt+setas. */
  ordenavel: boolean;
  renderizarCartao: (laco: Laco) => ReactNode;
  aoMover: (id: string, destinoFixado: boolean, indice: number) => Promise<void>;
  aoMoverUmaPosicao: (id: string, direcao: -1 | 1) => Promise<{ posicao: number; total: number } | null>;
  /** Pastas vivas: com elas o cartão arrasta para a lateral no PC e abre o menu no toque longo do celular. */
  pastas?: ReadonlyArray<{ id: string; nome: string }>;
  aoMoverParaPasta?: (id: string, pastaId: string | null) => Promise<void>;
  /** Pasta da lateral sob o cursor durante o arrasto (data-pasta-alvo), ou null. */
  aoMudarAlvoPasta?: (alvo: string | null) => void;
  /** Modo seleção (excluir e mover vários); ausente desliga o recurso. */
  selecao?: SelecaoMural;
}

export interface SelecaoMural {
  /** Laços marcados; null é o modo desligado. */
  ids: ReadonlySet<string> | null;
  aoMudar: (ids: ReadonlySet<string> | null) => void;
  /** PC: o círculo de marcar aparece no hover mesmo com o modo desligado. */
  circuloNoHover: boolean;
}

/** Pasta da lateral sob o ponto: itens marcados com data-pasta-alvo. */
function pastaSobPonto(x: number, y: number): string | null {
  const el = document.elementFromPoint(x, y);
  return el?.closest<HTMLElement>('[data-pasta-alvo]')?.dataset.pastaAlvo ?? null;
}

/** O clique sintético que vem depois de arrasto ou toque longo não pode abrir a edição. */
function engolirProximoClique() {
  const engolir = (c: Event) => {
    c.stopPropagation();
    c.preventDefault();
  };
  window.addEventListener('click', engolir, { capture: true, once: true });
  window.setTimeout(() => window.removeEventListener('click', engolir, { capture: true }), 400);
}

function acharRolavel(el: HTMLElement | null): HTMLElement | null {
  let atual = el?.parentElement ?? null;
  while (atual) {
    const { overflowY } = getComputedStyle(atual);
    if ((overflowY === 'auto' || overflowY === 'scroll') && atual.scrollHeight > atual.clientHeight) return atual;
    atual = atual.parentElement;
  }
  return null;
}

/** Índice de destino contado sem o próprio cartão, como `calcularMovimento` espera. */
export function indiceDoDestino(grupo: Laco[], arrastadoId: string, destino: Destino): number {
  const semArrastado = grupo.filter((l) => l.id !== arrastadoId);
  if (destino.alvoId === null) return 0;
  const pos = semArrastado.findIndex((l) => l.id === destino.alvoId);
  if (pos < 0) return semArrastado.length;
  return destino.lado === 'antes' ? pos : pos + 1;
}

export function MuralOrdenavel({
  fixados,
  outros,
  ordenavel,
  renderizarCartao,
  aoMover,
  aoMoverUmaPosicao,
  pastas,
  aoMoverParaPasta,
  aoMudarAlvoPasta,
  selecao,
}: MuralOrdenavelProps) {
  const [menuPastaDe, setMenuPastaDe] = useState<Laco | null>(null);
  const moveDePasta = Boolean(pastas && pastas.length > 0 && aoMoverParaPasta);
  const raiz = useRef<HTMLDivElement>(null);
  const [arrastadoId, setArrastadoId] = useState<string | null>(null);
  const [deslocamento, setDeslocamento] = useState({ x: 0, y: 0 });
  const [destino, setDestino] = useState<Destino | null>(null);
  const [anuncio, setAnuncio] = useState('');
  const focarDepois = useRef<string | null>(null);

  useEffect(() => {
    const id = focarDepois.current;
    if (!id) return;
    focarDepois.current = null;
    raiz.current?.querySelector<HTMLElement>(`[data-laco-id="${CSS.escape(id)}"]`)?.focus();
  });

  const calcularDestino = (x: number, y: number, idArrastado: string): Destino | null => {
    const el = raiz.current;
    if (!el) return null;
    const zonaVazia = el.querySelector<HTMLElement>('[data-zona-vazia="fixados"]');
    if (zonaVazia) {
      const r = zonaVazia.getBoundingClientRect();
      if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return { fixado: true, alvoId: null, lado: 'antes' };
    }
    let melhor: { distancia: number; destino: Destino } | null = null;
    for (const item of el.querySelectorAll<HTMLElement>('[data-laco-id]')) {
      const id = item.dataset.lacoId!;
      if (id === idArrastado) continue;
      const r = item.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const dentro = x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
      const distancia = dentro ? -1 : Math.hypot(x - cx, y - cy);
      if (!melhor || distancia < melhor.distancia) {
        melhor = {
          distancia,
          destino: { fixado: item.dataset.grupo === 'fixados', alvoId: id, lado: x < cx ? 'antes' : 'depois' },
        };
      }
    }
    return melhor?.destino ?? null;
  };

  const iniciarPonteiro = (ev: React.PointerEvent<HTMLDivElement>, laco: Laco) => {
    if ((ev.target as HTMLElement).closest(SELETOR_INTERATIVO)) return;
    if (ev.pointerType === 'touch') {
      iniciarToqueLongo(ev, laco);
      return;
    }
    if (ev.button !== 0 || (!ordenavel && !moveDePasta)) return;
    const origemX = ev.clientX;
    const origemY = ev.clientY;
    const cartao = ev.currentTarget;
    const rolavel = acharRolavel(cartao);
    let arrastando = false;
    let ultimoY = origemY;
    let destinoAtual: Destino | null = null;
    let alvoPasta: string | null = null;
    let rolagemBase = rolavel ? rolavel.scrollTop : window.scrollY;
    let timer: number | undefined;

    const rolagemAtual = () => (rolavel ? rolavel.scrollTop : window.scrollY);
    const rolarPerto = () => {
      const topo = rolavel ? rolavel.getBoundingClientRect().top : 0;
      const base = rolavel ? rolavel.getBoundingClientRect().bottom : window.innerHeight;
      let passo = 0;
      if (ultimoY < topo + MARGEM_ROLAGEM_PX) passo = -PASSO_ROLAGEM_PX;
      else if (ultimoY > base - MARGEM_ROLAGEM_PX) passo = PASSO_ROLAGEM_PX;
      if (passo === 0) return;
      if (rolavel) rolavel.scrollTop += passo;
      else window.scrollBy(0, passo);
    };

    const mover = (e: PointerEvent) => {
      ultimoY = e.clientY;
      if (!arrastando) {
        if (Math.hypot(e.clientX - origemX, e.clientY - origemY) < LIMIAR_ARRASTO_PX) return;
        arrastando = true;
        // Sem isso o navegador seleciona o texto dos cartões durante o arrasto.
        window.getSelection()?.removeAllRanges();
        document.body.style.userSelect = 'none';
        rolagemBase = rolagemAtual();
        setArrastadoId(laco.id);
        timer = window.setInterval(rolarPerto, 16);
      }
      setDeslocamento({ x: e.clientX - origemX, y: e.clientY - origemY + (rolagemAtual() - rolagemBase) });
      const alvo = moveDePasta ? pastaSobPonto(e.clientX, e.clientY) : null;
      if (alvo !== alvoPasta) {
        alvoPasta = alvo;
        aoMudarAlvoPasta?.(alvo);
      }
      destinoAtual = !alvo && ordenavel ? calcularDestino(e.clientX, e.clientY, laco.id) : null;
      setDestino(destinoAtual);
    };

    const encerrar = (soltou: boolean) => {
      window.removeEventListener('pointermove', mover);
      window.removeEventListener('pointerup', aoSoltar);
      window.removeEventListener('pointercancel', aoCancelar);
      window.clearInterval(timer);
      if (!arrastando) return;
      document.body.style.userSelect = '';
      window.getSelection()?.removeAllRanges();
      engolirProximoClique();
      setArrastadoId(null);
      setDeslocamento({ x: 0, y: 0 });
      setDestino(null);
      if (alvoPasta !== null) aoMudarAlvoPasta?.(null);
      if (!soltou) return;
      const resultado = decidirSoltura(alvoPasta, laco.pastaId, destinoAtual !== null);
      if (resultado.acao === 'mover-pasta') {
        const nome = resultado.pastaId ? pastas?.find((p) => p.id === resultado.pastaId)?.nome : null;
        setAnuncio(nome ? `Movido para a pasta ${nome}` : 'Movido para Sem pasta');
        void aoMoverParaPasta?.(laco.id, resultado.pastaId);
      } else if (resultado.acao === 'reordenar' && destinoAtual) {
        const grupo = destinoAtual.fixado ? fixados : outros;
        void aoMover(laco.id, destinoAtual.fixado, indiceDoDestino(grupo, laco.id, destinoAtual));
      }
    };
    const aoSoltar = () => encerrar(true);
    const aoCancelar = () => encerrar(false);

    window.addEventListener('pointermove', mover);
    window.addEventListener('pointerup', aoSoltar);
    window.addEventListener('pointercancel', aoCancelar);
  };

  /** Celular: segurar o cartão abre "Mover para pasta". O reordenar não usa toque, então não há conflito. */
  const iniciarToqueLongo = (ev: React.PointerEvent<HTMLDivElement>, laco: Laco) => {
    if (!moveDePasta && !selecao) return;
    const origemX = ev.clientX;
    const origemY = ev.clientY;
    const limpar = () => {
      window.clearTimeout(timer);
      window.removeEventListener('pointermove', mover);
      window.removeEventListener('pointerup', limpar);
      window.removeEventListener('pointercancel', limpar);
    };
    const mover = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - origemX, e.clientY - origemY) > TOLERANCIA_TOQUE_PX) limpar();
    };
    const timer = window.setTimeout(() => {
      limpar();
      engolirProximoClique();
      navigator.vibrate?.(10);
      setMenuPastaDe(laco);
    }, TOQUE_LONGO_MS);
    window.addEventListener('pointermove', mover);
    window.addEventListener('pointerup', limpar);
    window.addEventListener('pointercancel', limpar);
  };

  const aoTeclar = async (ev: React.KeyboardEvent<HTMLDivElement>, laco: Laco) => {
    if (!ordenavel || !ev.altKey) return;
    const direcao = ev.key === 'ArrowUp' || ev.key === 'ArrowLeft' ? -1 : ev.key === 'ArrowDown' || ev.key === 'ArrowRight' ? 1 : 0;
    if (direcao === 0) return;
    ev.preventDefault();
    ev.stopPropagation();
    const resultado = await aoMoverUmaPosicao(laco.id, direcao);
    if (!resultado) {
      setAnuncio(direcao === -1 ? 'Já está na primeira posição' : 'Já está na última posição');
      return;
    }
    focarDepois.current = laco.id;
    setAnuncio(`Movido para a posição ${resultado.posicao} de ${resultado.total}`);
  };

  const renderizarGrupo = (grupo: Laco[], nome: 'fixados' | 'outros') =>
    grupo.map((laco) => {
      const ehArrastado = laco.id === arrastadoId;
      const marcaAntes = destino?.alvoId === laco.id && destino.lado === 'antes';
      const marcaDepois = destino?.alvoId === laco.id && destino.lado === 'depois';
      return (
        <div
          key={laco.id}
          data-laco-id={laco.id}
          data-grupo={nome}
          tabIndex={ordenavel ? 0 : undefined}
          aria-keyshortcuts={ordenavel ? 'Alt+ArrowUp Alt+ArrowDown Alt+ArrowLeft Alt+ArrowRight' : undefined}
          onPointerDown={(ev) => iniciarPonteiro(ev, laco)}
          onKeyDown={(ev) => void aoTeclar(ev, laco)}
          onContextMenu={moveDePasta || selecao ? (ev) => ev.preventDefault() : undefined}
          className={`group/sel relative rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-brand ${
            ehArrastado ? 'pointer-events-none z-30 cursor-grabbing opacity-90 shadow-lg' : ''
          }`}
          style={ehArrastado ? { transform: `translate(${deslocamento.x}px, ${deslocamento.y}px)` } : undefined}
        >
          {marcaAntes && <span aria-hidden className="pointer-events-none absolute -left-2.5 top-0 bottom-0 w-1 rounded-full bg-brand" />}
          {renderizarCartao(laco)}
          {selecao && (selecao.ids || selecao.circuloNoHover) && (
            <Suspense fallback={null}>
              <SelecaoCartao laco={laco} selecao={selecao} />
            </Suspense>
          )}
          {marcaDepois && <span aria-hidden className="pointer-events-none absolute -right-2.5 top-0 bottom-0 w-1 rounded-full bg-brand" />}
        </div>
      );
    });

  const arrastando = arrastadoId !== null;
  const zonaFixarVisivel = arrastando && ordenavel && fixados.length === 0;

  return (
    <div ref={raiz} className="space-y-7">
      <p aria-live="polite" className="sr-only">
        {anuncio}
      </p>
      {zonaFixarVisivel && (
        <div
          data-zona-vazia="fixados"
          className={`flex h-16 items-center justify-center rounded-xl border border-dashed text-[13px] text-ink-muted ${
            destino?.fixado && destino.alvoId === null ? 'border-brand bg-brand-soft' : 'border-border-strong'
          }`}
        >
          Solte aqui para fixar
        </div>
      )}
      {fixados.length > 0 && (
        <section aria-label="Laços fixados" className="space-y-3">
          <h2 className="px-1 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">Fixados no topo</h2>
          <div className={GRADE}>{renderizarGrupo(fixados, 'fixados')}</div>
        </section>
      )}
      {outros.length > 0 && (
        <section aria-label="Outros laços" className="space-y-3">
          {fixados.length > 0 && (
            <h2 className="px-1 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">Outros laços</h2>
          )}
          <div className={GRADE}>{renderizarGrupo(outros, 'outros')}</div>
        </section>
      )}
      {menuPastaDe && (moveDePasta || selecao) && (
        <Suspense fallback={null}>
          <MenuMoverPasta
            pastas={moveDePasta ? pastas! : []}
            pastaAtual={menuPastaDe.pastaId ?? null}
            aoSelecionarVarios={
              selecao &&
              (() => {
                setMenuPastaDe(null);
                selecao.aoMudar(new Set([menuPastaDe.id]));
              })
            }
            aoEscolher={(pastaId) => {
              const id = menuPastaDe.id;
              setMenuPastaDe(null);
              focarDepois.current = id;
              if (pastaId !== (menuPastaDe.pastaId ?? null)) void aoMoverParaPasta?.(id, pastaId);
            }}
            aoFechar={() => {
              focarDepois.current = menuPastaDe.id;
              setMenuPastaDe(null);
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
