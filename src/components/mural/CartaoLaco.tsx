import { lazy, Suspense, useState, type CSSProperties } from 'react';
import { useTelaEstreita } from '../../hooks/useTelaEstreita';
import type { Pasta } from '../../contracts/pastas';

import {
  Bell,
  Maximize2,
  Repeat,
  Sparkles,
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

// Ações de Entrada, agendado e Desfeitos: fora do boot, o mural abre nos ativos.
const AcoesCartaoSecundarias = lazy(() => import('./AcoesCartaoSecundarias'));
// Editar, fixar e excluir do ativo (só no PC): fora do boot, aparecem no hover.
const AcoesCartaoAtivo = lazy(() => import('./AcoesCartaoAtivo'));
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

/** Cartão compacto do celular (LI-7): quantos itens do checklist aparecem antes do "+n". */
export const ITENS_NO_CELULAR = 3;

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

  const estreita = useTelaEstreita();
  const clicavel = estaAtivo || estaAgendado || naEntrada;
  const abreNoToque = estreita && clicavel;
  const rotuloSemTitulo = estaAgendado ? 'Recorrente agendado' : estaAtivo ? 'Lembrança rápida' : naEntrada ? 'Captura' : 'Laço desfeito';
  /* Celular: checklist mostra até 3 itens e o resto vira "+n". */
  const itensVisiveis = estreita ? laco.itens.slice(0, ITENS_NO_CELULAR) : laco.itens;
  const itensOcultos = laco.itens.length - itensVisiveis.length;
  const temInsignias = Boolean(
    (laco.lembrarEm && (estaAtivo || estaAgendado)) || recTexto || laco.tags.length || laco.canalOrigem || (desfeito && laco.desfeitoEm),
  );
  /* Celular e ativo: sem fileira de ações; a faixa de baixo só aparece se houver data, recorrência ou tag. */
  const semAcoesNoCartao = estreita && estaAtivo;

  const concluirComAnimacao = () => {
    setSaindo(true);
    setTimeout(() => {
      void aoDesfazer(laco.id);
    }, 180);
  };

  return (
    <article
      onClick={() => {
        if (clicavel && !saindo) aoEditar(laco);
      }}
      style={{
        backgroundColor: `var(--fita-${laco.corFita}-bg)`,
        borderColor: `var(--fita-${laco.corFita}-borda)`,
        boxShadow: 'var(--shadow-card)',
        '--tinta-fita': `var(--fita-${laco.corFita}-no)`,
      } as CSSProperties}
      className={`group relative flex flex-col rounded-2xl border transition-all duration-200 overflow-hidden ${
        clicavel ? 'cursor-pointer hover:-translate-y-0.5' : ''
      } ${saindo ? 'scale-95 opacity-0' : 'scale-100 opacity-100'}`}
    >
      {laco.imagemUrl && (
        <div
          onClick={(ev) => {
            ev.stopPropagation();
            aoAmpliarImagem(laco.imagemUrl!, laco.titulo || 'Imagem do laço');
          }}
          className="group/img relative max-h-48 w-full overflow-hidden border-b border-border-subtle/60 bg-subtle cursor-zoom-in celular:max-h-24"
        >
          <img
            src={laco.imagemUrl}
            alt={laco.titulo || 'Imagem anexada'}
            className="max-h-48 w-full object-cover celular:max-h-24 transition-transform duration-300 group-hover/img:scale-103"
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

      <div className="flex items-start justify-between gap-2 px-4 pt-3 pb-1 celular:px-3 celular:pt-2">
        <div className="min-w-0 flex-1 pt-1">
          {abreNoToque ? (
            /* Celular: o cartão some com os ícones de ação; o título vira o botão que abre o laço (LI-8). */
            <h3 className="text-sm font-semibold leading-snug text-ink">
              <button
                type="button"
                aria-haspopup="dialog"
                aria-label={`Abrir laço ${laco.titulo || rotuloSemTitulo}`}
                onClick={(ev) => {
                  ev.stopPropagation();
                  if (!saindo) aoEditar(laco);
                }}
                className={`line-clamp-2 w-full cursor-pointer text-start break-words rounded-sm focus-visible:outline-2 focus-visible:outline-brand ${
                  laco.titulo ? '' : 'text-xs font-medium text-ink-muted'
                }`}
              >
                {laco.titulo || rotuloSemTitulo}
              </button>
            </h3>
          ) : laco.titulo ? (
            <h3
              className={`text-sm font-semibold leading-snug break-words celular:line-clamp-2 ${
                desfeito ? riscado : 'text-ink'
              }`}
            >
              {laco.titulo}
            </h3>
          ) : (
            <span className={`text-xs font-medium ${desfeito ? 'text-(--tinta-fita)' : 'text-ink-muted'}`}>
              {rotuloSemTitulo}
            </span>
          )}
        </div>

        {estaAtivo && (
          <div className="-mt-1.5 -mr-2 shrink-0">
            <AnimacaoLacoCard corFita={laco.corFita} aoDesatarCompleto={concluirComAnimacao} />
          </div>
        )}
      </div>

      <div className="flex-1 px-4 pb-3 space-y-2 celular:px-3 celular:pb-2">
        {laco.modo === 'texto' && laco.texto && (
          <p
            className={`whitespace-pre-wrap text-xs leading-relaxed break-words celular:line-clamp-2 ${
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
            {itensVisiveis.map((item) => (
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
            {itensOcultos > 0 && (
              <li className="ps-5.5 text-xs text-ink-muted">+{itensOcultos}</li>
            )}
          </ul>
        )}
      </div>

      {!(semAcoesNoCartao && !temInsignias) && (
      <div
        onClick={estreita ? undefined : (ev) => ev.stopPropagation()}
        className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 celular:flex-nowrap celular:py-1.5"
      >
        {/* Celular: data, recorrência e tags numa linha só, com rolagem lateral em vez de quebrar. */}
        <div className="flex flex-wrap items-center gap-1.5 celular:min-w-0 celular:flex-1 celular:flex-nowrap celular:overflow-x-auto">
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

        <div onClick={(ev) => ev.stopPropagation()} className="flex shrink-0 items-center gap-1">
          {semAcoesNoCartao ? null : estaAtivo ? (
            /* Reserva a largura das três ações enquanto o pedaço chega. */
            <Suspense fallback={<span aria-hidden="true" className="w-26" />}>
              <AcoesCartaoAtivo laco={laco} aoEditar={aoEditar} aoAlternarFixado={aoAlternarFixado} aoExcluir={aoExcluir} />
            </Suspense>
          ) : (
            <Suspense fallback={null}>
              <AcoesCartaoSecundarias
                laco={laco}
                situacao={naEntrada ? 'entrada' : estaAgendado ? 'agendado' : 'desfeito'}
                estreita={estreita}
                aoReamarrar={aoReamarrar}
                aoTrazerParaHoje={aoTrazerParaHoje}
                aoMoverParaMural={aoMoverParaMural}
                pastasParaMover={pastasParaMover}
                aoExcluir={aoExcluir}
              />
            </Suspense>
          )}
        </div>
      </div>
      )}
    </article>
  );
}
