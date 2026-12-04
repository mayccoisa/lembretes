import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import {
  Bell,
  BellRing,
  CalendarClock,
  Filter,
  Moon,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { Laco } from './contracts/laco';
import { IconeLacinhoDiscreto } from './components/arte/IconeLacinhoDiscreto';
import { BarraDesfazerToast } from './components/mural/BarraDesfazerToast';
import { CartaoLaco } from './components/mural/CartaoLaco';
import { MuralOrdenavel } from './components/mural/MuralOrdenavel';
import { OPCOES_MODO_ORDEM } from './services/ordemLacos';
import { CompositorLaco } from './components/mural/CompositorLaco';
import { CANAL_ORIGEM_TRANSCRITO } from './contracts/transcricao';
import { useTranscricao } from './hooks/useTranscricao';
import { useVozRapida } from './hooks/useVozRapida';
import { rotuloDoAtalho } from './contracts/vozRapida';
import { AlternadorAba, type OpcaoAba } from './components/ui/AlternadorAba';
import { Botao } from './components/ui/Botao';
import { CampoTexto } from './components/ui/CampoTexto';
import { useTelaEstreita } from './hooks/useTelaEstreita';
import { useAtualizacao } from './hooks/useAtualizacao';
import { useCorFundoWidget } from './hooks/useCorFundoWidget';
import { useLacos } from './hooks/useLacos';
import { usePastas } from './hooks/usePastas';
import { FILTRO_TODAS } from './contracts/pastas';
const SeletorPastaMural = lazy(() =>
  import('./components/mural/SeletorPastaMural').then((m) => ({ default: m.SeletorPastaMural })),
);
import { BarraTags } from './components/mural/BarraTags';
import { mesmaTag } from './contracts/tags';
import { usePreferencias } from './hooks/usePreferencias';
import { recursosDaPlataforma } from './services/plataforma';

type AbaMural = 'entrada' | 'ativo' | 'agendado' | 'desfeito';

function abaInicial(): AbaMural {
  if (typeof window === 'undefined') return 'ativo';
  return new URLSearchParams(window.location.search).get('aba') === 'entrada' ? 'entrada' : 'ativo';
}
const recursos = recursosDaPlataforma();
// Modais carregam sob demanda: nenhum aparece na primeira pintura do mural (orçamento de boot).
const ModalConfigAtalho = lazy(() => import('./components/mural/ModalConfigAtalho').then((m) => ({ default: m.ModalConfigAtalho })));
const ModalConfirmarAtualizacao = lazy(() => import('./components/mural/ModalConfirmarAtualizacao').then((m) => ({ default: m.ModalConfirmarAtualizacao })));
const ModalEditarLaco = lazy(() => import('./components/mural/ModalEditarLaco').then((m) => ({ default: m.ModalEditarLaco })));
const ModalImagem = lazy(() => import('./components/mural/ModalImagem').then((m) => ({ default: m.ModalImagem })));
const ModalMelhoriasVersao = lazy(() => import('./components/mural/ModalMelhoriasVersao').then((m) => ({ default: m.ModalMelhoriasVersao })));
const ModalNotificacoesHoje = lazy(() => import('./components/mural/ModalNotificacoesHoje').then((m) => ({ default: m.ModalNotificacoesHoje })));
const DedoFlutuanteWidget = lazy(() => import('./components/widget/DedoFlutuanteWidget').then((m) => ({ default: m.DedoFlutuanteWidget })));
const ListaEntrada = lazy(() => import('./components/mural/ListaEntrada'));
const CabecalhoCelular = lazy(
  () => import('./components/mural/CabecalhoCelular'),
) as unknown as typeof import('./components/mural/CabecalhoCelular').default;
const FluxoConta = lazy(() => import('./components/conta/FluxoConta'));
const contaDisponivel = Boolean(import.meta.env.VITE_FIREBASE_PROJECT_ID && import.meta.env.VITE_FIREBASE_API_KEY)
  || (import.meta.env.DEV && import.meta.env.VITE_FIREBASE_EMULADOR === 'true');

interface TauriMetadataWindow {
  __TAURI_INTERNALS__?: {
    metadata?: {
      currentWindow?: {
        label?: string;
      };
    };
  };
}

function detectarModoJanelaWidget(): boolean {
  if (typeof window === 'undefined') return false;
  const labelTauri = (window as unknown as TauriMetadataWindow).__TAURI_INTERNALS__?.metadata
    ?.currentWindow?.label;
  const params = new URLSearchParams(window.location.search);
  const ehWidget = labelTauri === 'widget' || params.get('janela') === 'widget';
  if (ehWidget && typeof document !== 'undefined') {
    document.documentElement.classList.add('janela-widget');
  }
  return ehWidget;
}

export function App() {
  const modoJanelaWidget = detectarModoJanelaWidget();
  const [busca, setBusca] = useState('');
  const [aba, setAba] = useState<AbaMural>(abaInicial);
  const celular = useTelaEstreita();
  const [ultimaCaptura, setUltimaCaptura] = useState(0);
  const [somenteHoje, setSomenteHoje] = useState(false);
  const [faixaHojeDispensada, setFaixaHojeDispensada] = useState(false);
  const [lacoEditando, setLacoEditando] = useState<Laco | null>(null);
  const [imagemAmpliada, setImagemAmpliada] = useState<{ url: string; titulo: string } | null>(
    null
  );
  const [modalAtalhoAberto, setModalAtalhoAberto] = useState(false);
  const [modalHojeAberto, setModalHojeAberto] = useState(false);

  const prefs = usePreferencias();
  const [tagAtiva, setTagAtiva] = useState<string | null>(null);
  const pastas = usePastas();
  const [gerenciarPastasAberto, setGerenciarPastasAberto] = useState(false);
  // A Entrada mostra tudo o que chegou: o filtro de pasta vale para as outras abas.
  const filtroPastaAplicado = aba === 'entrada' ? FILTRO_TODAS : pastas.filtroPasta;
  const filtroPastaAtivo = filtroPastaAplicado.tipo !== 'todas';
  const lacos = useLacos(
    busca,
    somenteHoje && aba === 'ativo',
    prefs.modoOrdem,
    tagAtiva,
    filtroPastaAplicado,
    pastas.idsPastasVivas,
  );
  // Tag que saiu de uso (apagada ou renomeada por outro canal) deixa de filtrar.
  useEffect(() => {
    if (tagAtiva && !lacos.tagsEmUso.some((tag) => mesmaTag(tag, tagAtiva))) setTagAtiva(null);
  }, [tagAtiva, lacos.tagsEmUso]);
  // Compositor fechado quando o texto volta: vira laço novo, marcado como transcrito.
  // A fala é interpretada (data, tag, lista) sem chips: o laço já nasce preenchido (A-9).
  const transcricao = useTranscricao(async (texto) => {
    if (!texto) return;
    const { interpretarFala } = await import('./contracts/interpretarVoz');
    const fala = interpretarFala(texto, new Date());
    const lista = fala.itens.length > 0 && !fala.texto;
    await lacos.criar({
      texto: lista ? '' : [fala.texto, ...fala.itens].filter(Boolean).join('\n'),
      modo: lista ? 'checklist' : 'texto',
      itens: lista ? fala.itens.map((t, i) => ({ id: `fala-${Date.now()}-${i}`, texto: t, concluido: false })) : undefined,
      lembrarEm: fala.lembrarEm,
      tags: fala.tags,
      canalOrigem: CANAL_ORIGEM_TRANSCRITO,
    }, prefs.somAtivo);
  }, { escopoPendencia: modoJanelaWidget ? 'dedo' : undefined });
  // Voz sem abrir o mural (Fatia 4): só a janela do dedo registra o atalho e grava.
  const vozRapida = useVozRapida(transcricao, prefs.atalhoVoz, modoJanelaWidget && prefs.emTauri);
  const atualizacao = useAtualizacao(!modoJanelaWidget && recursos.autoUpdate);
  const corFundoWidget = useCorFundoWidget(modoJanelaWidget);

  if (!modoJanelaWidget && lacos.gatilhoFocoNovo !== ultimaCaptura) {
    setUltimaCaptura(lacos.gatilhoFocoNovo);
    setAba('ativo');
    setSomenteHoje(false);
  }

  if (modoJanelaWidget) {
    return (
      <Suspense fallback={null}>
      <DedoFlutuanteWidget
        modoJanelaNativa
        tom={prefs.tomAtalho}
        totalAtivos={lacos.totalAtivos}
        quantidadePendentes={lacos.totalPendentesAgora}
        quantidadeVencidos={lacos.quantidadeVencidos}
        aoAbrirLembrancas={() => void lacos.abrirMuralNativo(false)}
        aoMenuContexto={() => void prefs.mostrarMenuWidgetNativo()}
        aoIniciarArrasteNativo={lacos.iniciarArrasteJanela}
        corFundoTela={corFundoWidget}
        voz={
          prefs.emTauri
            ? {
                etapa: transcricao.etapa,
                nivel: transcricao.nivel,
                aviso: vozRapida.aviso,
                rotuloAtalho: rotuloDoAtalho(prefs.atalhoVoz),
                aoComecar: vozRapida.comecar,
                aoTerminar: vozRapida.terminar,
              }
            : undefined
        }
      />
      </Suspense>
    );
  }

  const temAtivosNaVisao =
    lacos.ativosFixados.length > 0 || lacos.ativosOutros.length > 0;

  const opcoesAba: OpcaoAba<AbaMural>[] = [
                ...(lacos.totalEntrada > 0 || aba === 'entrada'
                  ? [{ id: 'entrada' as const, rotulo: 'Entrada', contador: lacos.totalEntrada }]
                  : []),
                { id: 'ativo', rotulo: 'Ativos', contador: lacos.totalAtivos },
                ...(lacos.totalAgendados > 0 || aba === 'agendado'
                  ? [
                      {
                        id: 'agendado' as const,
                        rotulo: 'Próximos',
                        contador: lacos.totalAgendados,
                      },
                    ]
                  : []),
                { id: 'desfeito', rotulo: 'Desfeitos', contador: lacos.totalDesfeitos },
  ];
  const mudarAba = (nova: AbaMural) => {
    setAba(nova);
    if (nova !== 'ativo') setSomenteHoje(false);
  };

  const renderizarMural = (controleConta?: ReactNode) => (
    <div className="min-h-screen bg-canvas text-ink transition-colors">
      {recursos.widget && !prefs.emTauri && prefs.modoAtalho === 'flutuante' && (
        <Suspense fallback={null}>
        <DedoFlutuanteWidget
          modoJanelaNativa={false}
          tom={prefs.tomAtalho}
          totalAtivos={lacos.totalAtivos}
          quantidadePendentes={lacos.totalPendentesAgora}
          quantidadeVencidos={lacos.quantidadeVencidos}
          posicaoPreview={prefs.posicaoWidgetPreview}
          aoMoverPreview={prefs.moverWidgetPreview}
          aoAbrirLembrancas={() => setAba('ativo')}
          aoMenuContexto={() => setModalAtalhoAberto(true)}
          aoIniciarArrasteNativo={lacos.iniciarArrasteJanela}
        />
        </Suspense>
      )}

      {/* Barra superior fixa estilo Google Keep */}
      {celular ? (
        <Suspense fallback={<div className="h-[6.5rem] border-b border-border-subtle bg-canvas" />}>
          <CabecalhoCelular
            tomAtalho={prefs.tomAtalho}
            busca={busca}
            aoBuscar={setBusca}
            aba={aba}
            opcoesAba={opcoesAba}
            aoMudarAba={mudarAba}
            totalHoje={lacos.totalVencendoHoje}
            aoAbrirHoje={() => setModalHojeAberto(true)}
            modoOrdem={prefs.modoOrdem}
            opcoesOrdem={OPCOES_MODO_ORDEM}
            aoMudarOrdem={prefs.escolherModoOrdem}
            somAtivo={prefs.somAtivo}
            aoAlternarSom={prefs.alternarSom}
            tema={prefs.tema}
            aoAlternarTema={prefs.alternarTema}
            controleConta={controleConta}
            seletorPasta={
              aba !== 'entrada' ? (
                <Suspense fallback={null}>
                  <SeletorPastaMural
                  variante="fantasma"
                  contarLacos={lacos.contarLacosNaPasta}
                  gerenciarAberto={gerenciarPastasAberto}
                  aoMudarGerenciar={setGerenciarPastasAberto}
                />
                </Suspense>
              ) : undefined
            }
            aoGerenciarPastas={() => {
              if (aba === 'entrada') setAba('ativo');
              setGerenciarPastasAberto(true);
            }}
          />
        </Suspense>
      ) : (
      <header className="sticky top-0 z-30 border-b border-border-subtle bg-canvas/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <span
              style={{ backgroundColor: `var(--atalho-${prefs.tomAtalho}-bg)` }}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full shrink-0"
            >
              <IconeLacinhoDiscreto
                tamanho={16}
                corTracoCss={`var(--atalho-${prefs.tomAtalho}-traco)`}
              />
            </span>
            <div>
              <h1 className="text-sm font-semibold tracking-tight text-ink leading-tight">Lembretes</h1>
              <p className="text-[11px] text-ink-muted leading-tight">
                Amarre um laço para não esquecer
              </p>
            </div>
          </div>

          <div className="flex-1 min-w-52 max-w-sm">
            <CampoTexto
              value={busca}
              onChange={(ev) => setBusca(ev.target.value)}
              placeholder="Pesquisar nos seus laços..."
              aria-label="Pesquisar nos laços"
              iconeEsquerda={<Search className="h-3.5 w-3.5" />}
              acaoDireita={
                busca ? (
                  <button
                    type="button"
                    onClick={() => setBusca('')}
                    aria-label="Limpar busca"
                    className="text-ink-muted hover:text-ink cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                ) : null
              }
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <AlternadorAba
              valor={aba}
              aoMudar={(nova) => {
                setAba(nova);
                if (nova !== 'ativo') setSomenteHoje(false);
              }}
              opcoes={opcoesAba}
            />
            {aba !== 'entrada' && (
              <Suspense fallback={<span className="inline-block h-8 w-24" />}>
                <SeletorPastaMural
                contarLacos={lacos.contarLacosNaPasta}
                gerenciarAberto={gerenciarPastasAberto}
                aoMudarGerenciar={setGerenciarPastasAberto}
              />
              </Suspense>
            )}
            {aba === 'ativo' && (
              <AlternadorAba
                rotulo="Ordem dos laços"
                valor={prefs.modoOrdem}
                aoMudar={prefs.escolherModoOrdem}
                opcoes={OPCOES_MODO_ORDEM}
              />
            )}

            {/* Botao de Notificacoes de Hoje */}
            <Botao
              variante={lacos.totalVencendoHoje > 0 ? 'primario' : 'suave'}
              onClick={() => setModalHojeAberto(true)}
              title="Ver quantos lembretes vencem hoje"
              aria-label={`Notificações de hoje: ${lacos.totalVencendoHoje} lembretes`}
            >
              {lacos.totalVencendoHoje > 0 ? (
                <BellRing className="h-3.5 w-3.5" />
              ) : (
                <Bell className="h-3.5 w-3.5" />
              )}
              <span>Hoje ({lacos.totalVencendoHoje})</span>
            </Botao>

            {recursos.autoUpdate && (
            <Botao
                variante="suave"
                onClick={atualizacao.verificarAgora}
                disabled={atualizacao.verificando || atualizacao.instalando}
                title={`Versão atual v${atualizacao.versaoAtual} · Clique para procurar nova release`}
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${atualizacao.verificando ? 'animate-spin' : ''}`}
                />
                <span>v{atualizacao.versaoAtual}</span>
              </Botao>
            )}

            {recursos.widget && (
            <Botao
                variante="suave"
                onClick={() => setModalAtalhoAberto(true)}
                title="Escolher entre bolinha flutuante ou ícone na barra de ferramentas"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span>{prefs.modoAtalho === 'barra' ? 'Na barra' : 'Flutuante'}</span>
              </Botao>
            )}

            <Botao
              variante="suave"
              apenasIcone
              onClick={prefs.alternarSom}
              aria-label={prefs.somAtivo ? 'Silenciar som da fita' : 'Ativar som da fita'}
              title={prefs.somAtivo ? 'Som da fita ligado' : 'Som da fita desligado'}
            >
              {prefs.somAtivo ? (
                <Volume2 className="h-4 w-4" />
              ) : (
                <VolumeX className="h-4 w-4" />
              )}
            </Botao>

            <Botao
              variante="suave"
              apenasIcone
              onClick={prefs.alternarTema}
              aria-label={
                prefs.tema === 'claro' ? 'Mudar para tema escuro' : 'Mudar para tema claro'
              }
              title={prefs.tema === 'claro' ? 'Tema escuro' : 'Tema claro'}
            >
              {prefs.tema === 'claro' ? (
                <Moon className="h-4 w-4" />
              ) : (
                <Sun className="h-4 w-4" />
              )}
            </Botao>
            {controleConta}
          </div>
        </div>
      </header>
      )}

      <main className={`mx-auto max-w-6xl px-4 py-6 space-y-6 ${celular ? 'pb-32' : ''}`}>
        {/* Faixa de aviso de quantos lembretes vencem hoje */}
        {lacos.totalVencendoHoje > 0 && !faixaHojeDispensada && aba === 'ativo' && (
          <div className="mx-auto flex max-w-2xl flex-wrap items-center justify-between gap-2 rounded-2xl border border-border-strong bg-elevated px-4 py-2.5">
            <div className="flex items-center gap-2.5 text-xs">
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-warning-bg text-warning-ink">
                <BellRing className="h-3.5 w-3.5" />
              </span>
              <span className="text-ink font-medium">
                {lacos.totalVencendoHoje === 1
                  ? 'Você tem 1 lembrete que vence hoje.'
                  : `Você tem ${lacos.totalVencendoHoje} lembretes que vencem hoje.`}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <Botao
                variante={somenteHoje ? 'primario' : 'suave'}
                onClick={() => setSomenteHoje(!somenteHoje)}
              >
                <Filter className="h-3.5 w-3.5" />
                <span>{somenteHoje ? 'Mostrando só hoje' : 'Filtrar só hoje'}</span>
              </Botao>
              <Botao variante="suave" onClick={() => setModalHojeAberto(true)}>
                <span>Ver lista</span>
              </Botao>
              <Botao
                variante="fantasma"
                apenasIcone
                aria-label="Ocultar aviso de hoje"
                onClick={() => setFaixaHojeDispensada(true)}
              >
                <X className="h-3.5 w-3.5" />
              </Botao>
            </div>
          </div>
        )}

        <div
          className={
            celular
              ? aba === 'ativo' || aba === 'entrada'
                ? 'fixed inset-x-0 bottom-0 z-30 max-h-[70dvh] overflow-y-auto border-t border-border-subtle bg-canvas px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]'
                : 'hidden'
              : aba === 'ativo'
                ? 'block'
                : 'hidden'
          }
        >
          <CompositorLaco
            gatilhoFocoNovo={lacos.gatilhoFocoNovo}
            aoCriar={async (input) => {
              await lacos.criar(input, prefs.somAtivo);
            }}
            aoImportarImagem={lacos.importarImagem}
            aoSalvarRascunho={lacos.salvarRascunho}
            aoLimparRascunho={lacos.limparRascunho}
            transcricao={transcricao}
            tagsExistentes={lacos.tagsEmUso}
          />
        </div>

        <BarraTags
          tags={lacos.tagsEmUso}
          tagAtiva={tagAtiva}
          aoEscolher={setTagAtiva}
          contarLacos={lacos.contarLacosComTag}
          aoRenomear={lacos.renomearTag}
          aoApagar={lacos.apagarTag}
        />

        {aba === 'ativo' ? (
          temAtivosNaVisao ? (
            <MuralOrdenavel
              fixados={lacos.ativosFixados}
              outros={lacos.ativosOutros}
              ordenavel={prefs.modoOrdem === 'manual'}
              aoMover={lacos.mover}
              aoMoverUmaPosicao={lacos.moverUmaPosicao}
              renderizarCartao={(laco) => (
                <CartaoLaco
                  laco={laco}
                  aoDesfazer={async (id) => {
                    await lacos.desfazer(id, prefs.somAtivo);
                  }}
                  aoReamarrar={async (id) => {
                    await lacos.reamarrar(id, prefs.somAtivo);
                  }}
                  aoExcluir={lacos.excluir}
                  aoAlternarFixado={lacos.alternarFixado}
                  aoAlternarItemChecklist={lacos.alternarItemChecklist}
                  aoEditar={setLacoEditando}
                  aoAmpliarImagem={(url, titulo) => setImagemAmpliada({ url, titulo })}
                />
              )}
            />
          ) : (
            <div className="flex flex-col items-center justify-center py-16 text-center space-y-3">
              <span
                style={{ backgroundColor: `var(--atalho-${prefs.tomAtalho}-bg)` }}
                className="inline-flex h-12 w-12 items-center justify-center rounded-full"
              >
                <IconeLacinhoDiscreto
                  tamanho={22}
                  corTracoCss={`var(--atalho-${prefs.tomAtalho}-traco)`}
                />
              </span>
              <h2 className="text-base font-semibold text-ink">
                {somenteHoje
                  ? 'Nenhum lembrete pendente para hoje'
                  : busca || tagAtiva
                    ? 'Nenhum laço combina com esse filtro'
                    : filtroPastaAplicado.tipo === 'pasta'
                      ? 'Nenhum laço nesta pasta'
                      : filtroPastaAplicado.tipo === 'sem-pasta'
                        ? 'Todo laço já está numa pasta'
                        : 'Tudo em dia, mente leve!'}
              </h2>
              <p className="max-w-sm text-xs text-ink-muted leading-relaxed">
                {somenteHoje
                  ? 'Clique em Mostrando só hoje acima para voltar a ver todos os seus laços.'
                  : busca || tagAtiva
                    ? 'Tente outro termo, limpe a pesquisa ou desmarque a tag acima.'
                    : filtroPastaAtivo
                      ? filtroPastaAplicado.tipo === 'pasta'
                        ? 'Mova um laço para cá pela edição, no campo Pasta.'
                        : 'Escolha Todas no seletor de pasta para ver o mural inteiro.'
                      : celular
                        ? 'Amarre um laço rápido no campo lá embaixo com texto, checklist, imagem ou repetição.'
                        : 'Amarre um laço rápido ali em cima com texto, checklist, imagem ou repetição.'}
              </p>
            </div>
          )
        ) : aba === 'entrada' ? (
          <Suspense fallback={null}>
            <ListaEntrada
              lacos={lacos.entrada}
              cartao={(laco) => (
                <CartaoLaco
                  key={laco.id}
                  laco={laco}
                  aoDesfazer={async (id) => {
                    await lacos.desfazer(id, prefs.somAtivo);
                  }}
                  aoReamarrar={async (id) => {
                    await lacos.reamarrar(id, prefs.somAtivo);
                  }}
                  aoMoverParaMural={lacos.moverParaMural}
                  pastasParaMover={pastas.pastas}
                  aoExcluir={lacos.excluir}
                  aoAlternarFixado={lacos.alternarFixado}
                  aoAlternarItemChecklist={lacos.alternarItemChecklist}
                  aoEditar={setLacoEditando}
                  aoAmpliarImagem={(url, titulo) => setImagemAmpliada({ url, titulo })}
                />
              )}
            />
          </Suspense>
        ) : aba === 'agendado' ? (
          lacos.agendados.length > 0 ? (
            <section aria-label="Laços recorrentes aguardando próximo ciclo" className="space-y-3">
              <div className="flex items-center gap-2 px-1">
                <CalendarClock className="h-3.5 w-3.5 text-ink-muted" />
                <h2 className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  Concluídos hoje · Voltam automaticamente no próximo ciclo ({lacos.agendados.length})
                </h2>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 items-start">
                {lacos.agendados.map((laco) => (
                  <CartaoLaco
                    key={laco.id}
                    laco={laco}
                    aoDesfazer={async (id) => {
                      await lacos.desfazer(id, prefs.somAtivo);
                    }}
                    aoReamarrar={async (id) => {
                      await lacos.reamarrar(id, prefs.somAtivo);
                    }}
                    aoTrazerParaHoje={lacos.trazerAgendadoParaHoje}
                    aoExcluir={lacos.excluir}
                    aoAlternarFixado={lacos.alternarFixado}
                    aoAlternarItemChecklist={lacos.alternarItemChecklist}
                    aoEditar={setLacoEditando}
                    aoAmpliarImagem={(url, titulo) => setImagemAmpliada({ url, titulo })}
                  />
                ))}
              </div>
            </section>
          ) : (
            <div className="flex flex-col items-center justify-center py-16 text-center space-y-3">
              <CalendarClock className="h-8 w-8 text-ink-muted" />
              <h2 className="text-base font-semibold text-ink">
                Nenhum recorrente aguardando próximo ciclo
              </h2>
              <p className="max-w-sm text-xs text-ink-muted leading-relaxed">
                Quando você desfaz hoje um laço recorrente, ele descansa aqui e volta sozinho para
                Ativos quando chegar o próximo ciclo.
              </p>
            </div>
          )
        ) : lacos.desfeitos.length > 0 ? (
          <section aria-label="Laços desfeitos" className="space-y-3">
            <div className="flex items-center justify-between px-1">
              <h2 className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Laços já desfeitos ({lacos.desfeitos.length})
              </h2>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 items-start">
              {lacos.desfeitos.map((laco) => (
                <CartaoLaco
                  key={laco.id}
                  laco={laco}
                  aoDesfazer={async (id) => {
                    await lacos.desfazer(id, prefs.somAtivo);
                  }}
                  aoReamarrar={async (id) => {
                    await lacos.reamarrar(id, prefs.somAtivo);
                  }}
                  aoExcluir={lacos.excluir}
                  aoAlternarFixado={lacos.alternarFixado}
                  aoAlternarItemChecklist={lacos.alternarItemChecklist}
                  aoEditar={setLacoEditando}
                  aoAmpliarImagem={(url, titulo) => setImagemAmpliada({ url, titulo })}
                />
              ))}
            </div>
          </section>
        ) : (
          <div className="flex flex-col items-center justify-center py-16 text-center space-y-3">
            <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-subtle">
              <IconeLacinhoDiscreto tamanho={22} corTracoCss="var(--text-muted)" />
            </span>
            <h2 className="text-base font-semibold text-ink">Nenhum laço desfeito ainda</h2>
            <p className="max-w-sm text-xs text-ink-muted leading-relaxed">
              Quando você concluir uma lembrança puxando ou clicando no laço do card, ela vem
              descansar aqui caso queira reamarrar depois.
            </p>
          </div>
        )}
      </main>

      <Suspense fallback={null}>
      {modalHojeAberto && (
        <ModalNotificacoesHoje
          notificacoesNativas={recursos.notificacoesNativas}
          vencendoHoje={lacos.vencendoHoje}
          filtroHojeAtivo={somenteHoje}
          aoAlternarFiltroHoje={() => {
            setAba('ativo');
            setSomenteHoje(!somenteHoje);
          }}
          aoSelecionarLaco={setLacoEditando}
          aoTestarAlertaWindows={recursos.notificacoesNativas ? lacos.enviarNotificacaoResumoHoje : undefined}
          aoFechar={() => setModalHojeAberto(false)}
        />
      )}

      {modalAtalhoAberto && (
        <ModalConfigAtalho
          modoAtual={prefs.modoAtalho}
          tomAtual={prefs.tomAtalho}
          emTauri={prefs.emTauri}
          aoEscolherModo={prefs.escolherModoAtalho}
          aoEscolherTom={prefs.escolherTomAtalho}
          aoAbrirConfigBarraWindows={prefs.abrirConfigBarraWindows}
          atalhoVoz={prefs.atalhoVoz}
          aoEscolherAtalhoVoz={prefs.escolherAtalhoVoz}
          aoFechar={() => setModalAtalhoAberto(false)}
        />
      )}

      {lacoEditando && (
        <ModalEditarLaco
          laco={lacoEditando}
          aoSalvar={async (input) => {
            await lacos.atualizar(input);
          }}
          aoImportarImagem={lacos.importarImagem}
          aoFechar={() => setLacoEditando(null)}
          transcricao={transcricao}
          tagsExistentes={lacos.tagsEmUso}
          pastas={pastas.pastas.length > 0 ? pastas.pastas : undefined}
        />
      )}

      {imagemAmpliada && (
        <ModalImagem
          url={imagemAmpliada.url}
          titulo={imagemAmpliada.titulo}
          aoFechar={() => setImagemAmpliada(null)}
        />
      )}

      </Suspense>

      {lacos.ultimoDesfeito && (
        <BarraDesfazerToast
          laco={lacos.ultimoDesfeito}
          aoReamarrar={() =>
            lacos.ultimoDesfeito!.recorrencia
              ? void lacos.trazerAgendadoParaHoje(lacos.ultimoDesfeito!.id)
              : void lacos.reamarrar(lacos.ultimoDesfeito!.id, prefs.somAtivo)
          }
          aoDispensar={lacos.dispensarAvisoDesfeito}
        />
      )}

      {atualizacao.mensagemStatus && !lacos.ultimoDesfeito && (
        <div
          role="status"
          style={{ boxShadow: 'var(--shadow-elevated)' }}
          className="fixed bottom-5 left-1/2 z-40 flex -translate-x-1/2 items-center gap-2.5 rounded-xl border border-border-strong bg-elevated px-4 py-2"
        >
          <span className="text-xs font-medium text-ink">{atualizacao.mensagemStatus}</span>
          <Botao variante="suave" onClick={atualizacao.abrirMelhoriasVersaoAtual}>
            <Sparkles className="h-3.5 w-3.5" />
            <span>Ver melhorias</span>
          </Botao>
          <Botao
            variante="fantasma"
            apenasIcone
            aria-label="Fechar aviso"
            onClick={atualizacao.dispensarMensagemStatus}
          >
            <X className="h-3.5 w-3.5" />
          </Botao>
        </div>
      )}

      <Suspense fallback={null}>
      {recursos.autoUpdate && atualizacao.infoPendente && (
        <ModalConfirmarAtualizacao
          info={atualizacao.infoPendente}
          instalando={atualizacao.instalando}
          progresso={atualizacao.progresso}
          erro={atualizacao.erroInstalacao}
          aoConfirmar={atualizacao.confirmarEInstalar}
          aoRecusar={atualizacao.recusarPorAgora}
        />
      )}

      {recursos.autoUpdate && atualizacao.novidadesPosUpdate && (
        <ModalMelhoriasVersao
          novidades={atualizacao.novidadesPosUpdate}
          aoFechar={atualizacao.fecharModalMelhorias}
        />
      )}
      </Suspense>
    </div>
  );

  if (!contaDisponivel) return renderizarMural();

  return (
    <Suspense fallback={lacos.gatilhoFocoNovo > 0 ? renderizarMural() : (
      <div role="status" className="grid min-h-dvh place-items-center bg-canvas p-6 text-sm text-ink-secondary">
        Abrindo Lembretes…
      </div>
    )}>
      <FluxoConta renderizarMural={renderizarMural} sincronizacaoDisponivel={prefs.emTauri}
        gatilhoCaptura={lacos.gatilhoFocoNovo} tema={prefs.tema} aoAlternarTema={prefs.alternarTema} />
    </Suspense>
  );
}
