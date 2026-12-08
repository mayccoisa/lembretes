import { lazy, Suspense, useState, type CSSProperties } from 'react';
import type { Pasta } from '../../contracts/pastas';

import {
  Bell,
  CalendarCheck,
  Maximize2,
  Pencil,
  Pin,
  Repeat,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  lacoEstaOcultoAteProximoCiclo,
  rotuloRecorrencia,
  type Laco,
} from '../../contracts/laco';
import { AnimacaoLacoCard } from '../arte/AnimacaoLacoCard';
import { useEstadoFonteWeb } from '../../hooks/useEstadoFonteWeb';
import { Botao } from '../ui/Botao';
import { Insignia } from '../ui/Insignia';
import { IconeDaTag } from '../tags/IconeDaTag';

const MoverParaPasta = lazy(() => import('./MoverParaPasta'));
// Lixeira do cartão ativo: fora do boot (o mural abre sem ela e ela chega logo depois).
const BotaoExcluirConfirmando = lazy(() =>
  import('./BotaoExcluirConfirmando').then((m) => ({ default: m.BotaoExcluirConfirmando })),
);
const AvisoTextoACaminho = lazy(() => import('./AvisoTextoACaminho').then((m) => ({ default: m.AvisoTextoACaminho })));

interface CartaoLacoProps {
  laco: Laco;
  aoDesfazer: (id: string) => Promise<void>;
  aoReamarrar: (id: string) => Promise<void>;
  aoTrazerParaHoje?: (id: string) => Promise<void>;
  /** Só na aba Entrada: leva a captura do celular para o mural. */
  aoMoverParaMural?: (id: string, pastaId?: string | null) => Promise<void>;
  /** Pastas para escolher ao mover da Entrada (opcional: mover sem pasta continua a um clique). */
  pastasParaMover?: ReadonlyArray<Pick<Pasta, 'id' | 'nome'>>;
  aoExcluir: (id: string) => Promise<void>;
  aoAlternarFixado: (laco: Laco) => Promise<void>;
  aoAlternarItemChecklist: (laco: Laco, itemId: string) => Promise<void>;
  aoEditar: (laco: Laco) => void;
  aoAmpliarImagem: (url: string, titulo: string) => void;
}

function formatarDataCurta(iso: string): string {
  const data = new Date(iso);
  if (Number.isNaN(data.getTime())) return '';
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(data);
}

export function CartaoLaco({
  laco,
  aoDesfazer,
  aoReamarrar,
  aoTrazerParaHoje,
  aoMoverParaMural,
  pastasParaMover = [],
  aoExcluir,
  aoAlternarFixado,
  aoAlternarItemChecklist,
  aoEditar,
  aoAmpliarImagem,
}: CartaoLacoProps) {
  const [saindo, setSaindo] = useState(false);
  const estadoWeb = useEstadoFonteWeb();
  const imagemNaoSalva = estadoWeb.imagensComFalha.has(laco.id);

  const estaAgendado = lacoEstaOcultoAteProximoCiclo(laco);
  const estaAtivo = laco.estado === 'ativo' && !estaAgendado;
  const naEntrada = laco.estado === 'entrada';
  const vencido =
    estaAtivo && Boolean(laco.lembrarEm && new Date(laco.lembrarEm).getTime() <= Date.now());
  const recTexto = rotuloRecorrencia(laco.recorrencia, laco.intervaloRecorrencia);
  const desfeito = laco.estado === 'desfeito';
  /* Texto riscado do desfeito na tinta da fita (4,6:1 ou mais no claro), nunca cinza com opacidade. */
  const riscado = 'line-through text-(--tinta-fita)';

  const concluirComAnimacao = () => {
    setSaindo(true);
    setTimeout(() => {
      void aoDesfazer(laco.id);
    }, 180);
  };

  return (
    <article
      onClick={() => {
        if ((estaAtivo || estaAgendado || naEntrada) && !saindo) aoEditar(laco);
      }}
      style={{
        backgroundColor: `var(--fita-${laco.corFita}-bg)`,
        borderColor: `var(--fita-${laco.corFita}-borda)`,
        boxShadow: 'var(--shadow-card)',
        '--tinta-fita': `var(--fita-${laco.corFita}-no)`,
      } as CSSProperties}
      className={`group relative flex flex-col rounded-2xl border transition-all duration-200 overflow-hidden ${
        estaAtivo || estaAgendado || naEntrada ? 'cursor-pointer hover:-translate-y-0.5' : ''
      } ${saindo ? 'scale-95 opacity-0' : 'scale-100 opacity-100'}`}
    >
      {laco.imagemUrl && (
        <div
          onClick={(ev) => {
            ev.stopPropagation();
            aoAmpliarImagem(laco.imagemUrl!, laco.titulo || 'Imagem do laço');
          }}
          className="group/img relative max-h-48 w-full overflow-hidden border-b border-border-subtle/60 bg-subtle cursor-zoom-in"
        >
          <img
            src={laco.imagemUrl}
            alt={laco.titulo || 'Imagem anexada'}
            className="max-h-48 w-full object-cover transition-transform duration-300 group-hover/img:scale-103"
          />
          <span className="absolute bottom-2 right-2 inline-flex h-6 w-6 items-center justify-center rounded-md bg-panel/85 text-ink opacity-0 group-hover/img:opacity-100 transition-opacity">
            <Maximize2 className="h-3.5 w-3.5" />
          </span>
        </div>
      )}

      {imagemNaoSalva && (
        <div role="status" onClick={(ev) => ev.stopPropagation()}
          className="flex items-center justify-between gap-2 bg-warning-bg ps-3 pe-1 py-1 text-xs text-warning-ink">
          <span>Não foi possível salvar a imagem. O texto já está salvo.</span>
          <Botao variante="fantasma" onClick={estadoWeb.tentarDeNovo}>Tentar de novo</Botao>
        </div>
      )}

      <div className="flex items-start justify-between gap-2 px-4 pt-3 pb-1 celular:px-3">
        <div className="min-w-0 flex-1 pt-1">
          {laco.titulo ? (
            <h3
              className={`text-sm font-semibold leading-snug break-words ${
                desfeito ? riscado : 'text-ink'
              }`}
            >
              {laco.titulo}
            </h3>
          ) : (
            <span className={`text-xs font-medium ${desfeito ? 'text-(--tinta-fita)' : 'text-ink-muted'}`}>
              {estaAgendado
                ? 'Recorrente agendado'
                : estaAtivo
                  ? 'Lembrança rápida'
                  : 'Laço desfeito'}
            </span>
          )}
        </div>

        {estaAtivo && (
          <div className="-mt-1.5 -mr-2 shrink-0">
            <AnimacaoLacoCard corFita={laco.corFita} aoDesatarCompleto={concluirComAnimacao} />
          </div>
        )}
      </div>

      <div className="flex-1 px-4 pb-3 space-y-2 celular:px-3">
        {laco.modo === 'texto' && laco.texto && (
          <p
            className={`whitespace-pre-wrap text-xs leading-relaxed break-words ${
              desfeito ? riscado : 'text-ink-secondary'
            }`}
          >
            {laco.texto}
          </p>
        )}

        <Suspense fallback={null}>
          <AvisoTextoACaminho lacoId={laco.id} />
        </Suspense>

        {laco.modo === 'checklist' && laco.itens.length > 0 && (
          <ul className="space-y-1.5">
            {laco.itens.map((item) => (
              <li
                key={item.id}
                onClick={(ev) => {
                  ev.stopPropagation();
                  if (estaAtivo) void aoAlternarItemChecklist(laco, item.id);
                }}
                className="flex items-start gap-2 text-xs"
              >
                <input
                  type="checkbox"
                  aria-label={item.texto || 'Item sem texto'}
                  checked={item.concluido}
                  onChange={() => {}}
                  disabled={!estaAtivo}
                  className="mt-0.5 h-3.5 w-3.5 rounded accent-brand cursor-pointer"
                />
                <span
                  className={`leading-snug break-words ${
                    desfeito
                      ? riscado
                      : item.concluido
                        ? 'line-through text-ink-muted'
                        : 'text-ink'
                  }`}
                >
                  {item.texto}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div
        onClick={(ev) => ev.stopPropagation()}
        className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
      >
        <div className="flex flex-wrap items-center gap-1.5">
          {laco.lembrarEm && (estaAtivo || estaAgendado) && (
            <Insignia tom={vencido ? 'alerta' : 'fita'} corFita={laco.corFita}>
              <Bell className="h-3 w-3" />
              <span>{formatarDataCurta(laco.lembrarEm)}</span>
            </Insignia>
          )}

          {recTexto && (
            <Insignia tom="fita" corFita={laco.corFita}>
              <Repeat className="h-3 w-3" />
              <span>{recTexto}</span>
            </Insignia>
          )}

          {laco.tags.map((tag) => (
            <Insignia key={tag} tom="tag" tag={tag}>
              <IconeDaTag nome={tag} className="h-3 w-3" />
              <span>#{tag}</span>
            </Insignia>
          ))}

          {laco.canalOrigem && (
            <Insignia tom="destaque">
              <Sparkles className="h-3 w-3" />
              <span>{laco.canalOrigem}</span>
            </Insignia>
          )}

          {desfeito && laco.desfeitoEm && (
            <Insignia tom="fita" corFita={laco.corFita}>
              <span>Desfeito {formatarDataCurta(laco.desfeitoEm)}</span>
            </Insignia>
          )}
        </div>

        <div className="flex items-center gap-1">
          {estaAtivo ? (
            <>
              <Botao
                variante="fantasma"
                apenasIcone
                aria-label="Editar laço"
                title="Editar laço"
                onClick={() => aoEditar(laco)}
                style={{ color: `var(--fita-${laco.corFita}-no)` }}
                className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 celular:opacity-100 celular:hover:bg-transparent"
              >
                <Pencil className="h-3.5 w-3.5" />
              </Botao>
              <Botao
                variante="fantasma"
                aria-pressed={laco.fixado}
                apenasIcone
                aria-label={laco.fixado ? 'Desafixar' : 'Fixar no topo'}
                title={laco.fixado ? 'Fixado no topo' : 'Fixar no topo'}
                onClick={() => void aoAlternarFixado(laco)}
                style={{ color: `var(--fita-${laco.corFita}-no)` }}
                className={
                  laco.fixado
                    ? 'celular:hover:bg-transparent'
                    : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100 celular:opacity-100 celular:hover:bg-transparent'
                }
              >
                <Pin aria-hidden="true" className="h-3.5 w-3.5" fill={laco.fixado ? 'currentColor' : 'none'} />
              </Botao>
              <Suspense fallback={<span aria-hidden="true" className="w-8 celular:w-11" />}>
                <BotaoExcluirConfirmando
                  aoExcluir={() => aoExcluir(laco.id)}
                  style={{ color: `var(--fita-${laco.corFita}-no)` }}
                  className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 celular:opacity-100 celular:hover:bg-transparent"
                />
              </Suspense>
            </>
          ) : laco.estado === 'entrada' ? (
            <>
              {aoMoverParaMural && (
                <Botao
                  variante="suave"
                  onClick={() => void aoMoverParaMural(laco.id)}
                  title="Levar este laço para os ativos do mural"
                >
                  <span>Mover para o mural</span>
                </Botao>
              )}
              {aoMoverParaMural && pastasParaMover.length > 0 && (
                <Suspense fallback={null}>
                  <MoverParaPasta pastas={pastasParaMover} aoEscolher={(pastaId) => void aoMoverParaMural(laco.id, pastaId)} />
                </Suspense>
              )}
              <Botao
                variante="perigo"
                apenasIcone
                aria-label="Excluir definitivamente"
                title="Excluir definitivamente"
                onClick={() => void aoExcluir(laco.id)}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Botao>
            </>
          ) : estaAgendado ? (
            <>
              {aoTrazerParaHoje && (
                <Botao
                  variante="suave"
                  onClick={() => void aoTrazerParaHoje(laco.id)}
                  title="Mostrar novamente nos laços ativos hoje"
                >
                  <CalendarCheck className="h-3.5 w-3.5" />
                  <span>Trazer p/ hoje</span>
                </Botao>
              )}
              <Botao
                variante="perigo"
                apenasIcone
                aria-label="Excluir definitivamente"
                title="Excluir definitivamente"
                onClick={() => void aoExcluir(laco.id)}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Botao>
            </>
          ) : (
            <>
              <Botao
                variante="fita"
                onClick={() => void aoReamarrar(laco.id)}
                title="Amarrar este laço novamente"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reamarrar</span>
              </Botao>
              <Botao
                variante="fitaPerigo"
                apenasIcone
                aria-label="Excluir definitivamente"
                title="Excluir definitivamente"
                onClick={() => void aoExcluir(laco.id)}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Botao>
            </>
          )}
        </div>
      </div>
    </article>
  );
}
