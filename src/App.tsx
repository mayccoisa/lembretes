import { lazy, Suspense, useEffect, useMemo, useState, type ReactNode } from 'react';
import { contarVisao } from './contracts/contagemVisao';
import { assinarPedidoVisaoHoje, pedirVisaoHoje } from './services/lacosService';
import {
  CalendarClock,
  RefreshCw,
  Sparkles,
  X,
} from 'lucide-react';
import type { Laco } from './contracts/laco';
import { IconeLacinhoDiscreto } from './components/arte/IconeLacinhoDiscreto';
import { CartaoLaco } from './components/mural/CartaoLaco';
import { MuralOrdenavel } from './components/mural/MuralOrdenavel';
import { OPCOES_MODO_ORDEM } from './services/ordemLacos';
import { CompositorLaco } from './components/mural/CompositorLaco';
import { CANAL_ORIGEM_TRANSCRITO } from './contracts/transcricao';
import { useTranscricao } from './hooks/useTranscricao';
import { useVozRapida } from './hooks/useVozRapida';
import { rotuloDoAtalho } from './contracts/vozRapida';
import { type OpcaoAba } from './components/ui/AlternadorAba';
import { Botao } from './components/ui/Botao';
import { useTelaEstreita } from './hooks/useTelaEstreita';
import { useAtualizacao } from './hooks/useAtualizacao';
import { useCorFundoWidget } from './hooks/useCorFundoWidget';
import { useLacos } from './hooks/useLacos';
import { useCadastroTags } from './hooks/useCadastroTags';
import { usePastas } from './hooks/usePastas';
import { FILTRO_TODAS, pastaDoLacoNovo } from './contracts/pastas';
const SeletorPastaMural = lazy(() =>
  import('./components/mural/SeletorPastaMural').then((m) => ({ default: m.SeletorPastaMural })),
);
// O cabeçalho do celular entra no boot: carregado sob demanda, ele piscava em branco ao abrir o mural.
import CabecalhoCelular from './components/mural/CabecalhoCelular';
import LateralMural from './components/mural/LateralMural';
// O cartão Conecte sua IA chega logo depois do primeiro paint: fora do boot (T-09).
const CartaoConecteIa = lazy(() => import('./components/conectar-ia/CartaoConecteIa').then((m) => ({ default: m.CartaoConecteIa })));
import { CAMINHO_TUTORIAL_CONECTAR_IA } from './contracts/conexoesIa';
import BarraSuperiorPC from './components/mural/BarraSuperiorPC';
import { mesmaTag, temTag } from './contracts/tags';
import { usePreferencias } from './hooks/usePreferencias';
import { recursosDaPlataforma } from './services/plataforma';

/** Conta vista pelo Conectar IA: quem está logado e como pedir para entrar. */
interface ContaConectarIa {
  uid: string | null;
  /** O gatilho devolve o foco quando a entrada na conta fecha. */
  aoEntrar: (gatilho: HTMLButtonElement) => void;
}

type AbaMural = 'entrada' | 'ativo' | 'agendado' | 'desfeito';

function abaInicial(): AbaMural {
  if (typeof window === 'undefined') return 'ativo';
  return new URLSearchParams(window.location.search).get('aba') === 'entrada' ? 'entrada' : 'ativo';
}
const recursos = recursosDaPlataforma();
// Modais carregam sob demanda: nenhum aparece na primeira pintura do mural (orçamento de boot).
const ModalConectarIa = lazy(() => import('./components/conectar-ia/ModalConectarIa'));
const ModalConfigAtalho = lazy(() => import('./components/mural/ModalConfigAtalho').then((m) => ({ default: m.ModalConfigAtalho })));
const ModalConfirmarAtualizacao = lazy(() => import('./components/mural/ModalConfirmarAtualizacao').then((m) => ({ default: m.ModalConfirmarAtualizacao })));
const ModalEditarLaco = lazy(() => import('./components/mural/ModalEditarLaco').then((m) => ({ default: m.ModalEditarLaco })));
const ModalImagem = lazy(() => import('./components/mural/ModalImagem').then((m) => ({ default: m.ModalImagem })));
const ModalMelhoriasVersao = lazy(() => import('./components/mural/ModalMelhoriasVersao').then((m) => ({ default: m.ModalMelhoriasVersao })));
const ModalNotificacoesHoje = lazy(() => import('./components/mural/ModalNotificacoesHoje').then((m) => ({ default: m.ModalNotificacoesHoje })));
// Sem tela: põe o texto da voz no laço amarrado antes de a fila terminar.
const OuvinteTextoACaminho = lazy(() => import('./components/mural/OuvinteTextoACaminho').then((m) => ({ default: m.OuvinteTextoACaminho })));
// O aviso de desfazer só aparece depois de desfazer um laço: fica fora do boot.
const BarraDesfazerToast = lazy(() => import('./components/mural/BarraDesfazerToast').then((m) => ({ default: m.BarraDesfazerToast })));
const DedoFlutuanteWidget = lazy(() => import('./components/widget/DedoFlutuanteWidget').then((m) => ({ default: m.DedoFlutuanteWidget })));
const PaginaTags = lazy(() => import('./components/tags/PaginaTags'));
// Modo seleção: a barra só existe depois do primeiro uso, fora do boot.
const BarraSelecao = lazy(() => import('./components/mural/BarraSelecao'));
const ListaEntrada = lazy(() => import('./components/mural/ListaEntrada'));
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
  const [lateralAberta, setLateralAberta] = useState(false);
  const [lacoEditando, setLacoEditando] = useState<Laco | null>(null);
  const [imagemAmpliada, setImagemAmpliada] = useState<{ url: string; titulo: string } | null>(
    null
  );
  const [modalAtalhoAberto, setModalAtalhoAberto] = useState(false);
  const [modalConectarIaAberto, setModalConectarIaAberto] = useState(false);
  const [modalHojeAberto, setModalHojeAberto] = useState(false);

  const prefs = usePreferencias();
  const [tagAtiva, setTagAtiva] = useState<string | null>(null);
  const pastas = usePastas();
  const [pastaAlvoArrasto, setPastaAlvoArrasto] = useState<string | null>(null);
  const [gerenciarPastasAberto, setGerenciarPastasAberto] = useState(false);
  const [tela, setTela] = useState<'mural' | 'tags'>('mural');
  const cadastroTags = useCadastroTags();
  // Modo seleção (excluir e mover vários): null é desligado.
  const [selecao, setSelecao] = useState<ReadonlySet<string> | null>(null);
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
  // Laço criado com uma pasta aberta nasce nela; a janela do atalho não olha pasta nenhuma.
  const pastaNova = modoJanelaWidget ? null : pastaDoLacoNovo(filtroPastaAplicado, pastas.idsPastasVivas);
  // Tag que saiu de uso (apagada ou renomeada por outro canal) deixa de filtrar.
  useEffect(() => {
    if (tagAtiva && !lacos.tagsEmUso.some((tag) => mesmaTag(tag, tagAtiva))) setTagAtiva(null);
  }, [tagAtiva, lacos.tagsEmUso]);
  /** Sugestões do campo de tags: as em uso primeiro, depois as cadastradas sem laço. */
  const tagsSugeridas = useMemo(
    () => [...lacos.tagsEmUso, ...cadastroTags.nomesVivos.filter((nome) => !temTag(lacos.tagsEmUso, nome))],
    [lacos.tagsEmUso, cadastroTags.nomesVivos]
  );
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
      pastaId: pastaNova,
    }, prefs.somAtivo);
  }, { escopoPendencia: modoJanelaWidget ? 'dedo' : undefined });
  // Voz sem abrir o mural (Fatia 4): só a janela do dedo registra o atalho e grava.
  const vozRapida = useVozRapida(transcricao, prefs.atalhoVoz, modoJanelaWidget && prefs.emTauri);
  const atualizacao = useAtualizacao(!modoJanelaWidget && recursos.autoUpdate);
  const corFundoWidget = useCorFundoWidget(modoJanelaWidget);

  // A pílula da barrinha pede a lista de hoje: o mural troca para Ativos só com os de hoje.
  useEffect(() => {
    if (modoJanelaWidget) return;
    return assinarPedidoVisaoHoje(() => {
      setAba('ativo');
      setSomenteHoje(true);
    });
  }, [modoJanelaWidget]);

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
        aparencia={prefs.aparenciaAtalho}
        aoAbrirHoje={() => {
          pedirVisaoHoje();
          void lacos.abrirMuralNativo(false);
        }}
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
                aoTentarDeNovo: transcricao.tentarDeNovo,
                cota: transcricao.cota,
              }
            : undefined
        }
      />
      </Suspense>
    );
  }

  const selecionando = selecao !== null;
  const barraSelecao = selecionando ? (
    <Suspense fallback={null}>
      <BarraSelecao
        visao={`${aba}|${JSON.stringify(pastas.filtroPasta)}|${tagAtiva}|${somenteHoje}`}
        selecao={selecao}
        lacos={lacos}
        celular={celular}
        pastas={pastas.pastas}
        aoSair={() => setSelecao(null)}
      />
    </Suspense>
  ) : null;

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
  const nomeVisao =
    aba === 'ativo'
      ? somenteHoje ? 'Hoje' : 'Todos os laços'
      : (opcoesAba.find((o) => o.id === aba)?.rotulo ?? '');
  const tituloVisao = filtroPastaAtivo ? `${nomeVisao} · ${pastas.rotuloFiltro}` : nomeVisao;
  const contagemVisao = contarVisao(aba, lacos);
  const mudarAba = (nova: AbaMural) => {
    setAba(nova);
    if (nova !== 'ativo') setSomenteHoje(false);
  };

  /** No PC abre o modal; no /app do navegador leva ao tutorial do site. */
  const abrirConectarIa = recursos.conectarIaNoApp
    ? () => setModalConectarIaAberto(true)
    : () => window.location.assign(CAMINHO_TUTORIAL_CONECTAR_IA);
  const renderizarMural = (controleConta?: ReactNode, contaIa?: ContaConectarIa) => (
    <div className="min-h-screen bg-canvas text-ink transition-colors">

      {/* Barra superior fixa estilo Google Keep */}
      {celular ? (
          tela === 'tags' ? null : <CabecalhoCelular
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
            aoConectarIa={abrirConectarIa}
            tags={lacos.tagsEmUso}
            tagAtiva={tagAtiva}
            aoEscolherTag={setTagAtiva}
            aoGerenciarTags={() => setTela('tags')}
            seletorPasta={
              aba !== 'entrada' ? (
                <Suspense fallback={<span className="flex h-11 items-center px-1 text-lg font-semibold text-ink">{pastas.rotuloFiltro}</span>}>
                  <SeletorPastaMural
                  variante="titulo"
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
      ) : (
        <>
          {lateralAberta && (
            <div aria-hidden="true" className="fixed inset-0 z-40 bg-overlay min-[900px]:hidden" onClick={() => setLateralAberta(false)} />
          )}
          <LateralMural
            aberta={lateralAberta}
            aba={aba}
            opcoesAba={opcoesAba}
            somenteHoje={somenteHoje}
            totalHoje={lacos.totalVencendoHoje}
            aoIrPara={(nova, hoje) => {
              setAba(nova);
              setSomenteHoje(nova === 'ativo' && Boolean(hoje));
              setLateralAberta(false);
              setTela('mural');
            }}
            pastas={pastas.pastas}
            filtroPasta={pastas.filtroPasta}
            aoFiltrarPasta={(filtro) => {
              setTela('mural');
              if (aba === 'entrada') setAba('ativo');
              pastas.definirFiltroPasta(filtro);
            }}
            contarLacosNaPasta={lacos.contarLacosNaPasta}
            pastaAlvoArrasto={pastaAlvoArrasto}
            gerenciarPastasAberto={gerenciarPastasAberto}
            aoMudarGerenciarPastas={setGerenciarPastasAberto}
            aoCriarPasta={pastas.criarPasta}
            aoRenomearPasta={pastas.renomearPasta}
            aoApagarPasta={pastas.apagarPasta}
            tags={lacos.tagsEmUso}
            tagAtiva={tagAtiva}
            aoEscolherTag={(tag) => {
              setTagAtiva(tag);
              setTela('mural');
            }}
            naPaginaTags={tela === 'tags'}
            aoGerenciarTags={() => {
              setTela('tags');
              setLateralAberta(false);
            }}
            controleConta={controleConta}
            cartaoIa={
              <Suspense fallback={null}><CartaoConecteIa
                uid={contaIa?.uid}
                aoAbrir={recursos.conectarIaNoApp ? abrirConectarIa : undefined}
                href={recursos.conectarIaNoApp ? undefined : CAMINHO_TUTORIAL_CONECTAR_IA}
              /></Suspense>
            }
          />
            {tela !== 'tags' && <BarraSuperiorPC
              busca={busca}
              aoBuscar={setBusca}
              aoAbrirLateral={() => setLateralAberta(true)}
              totalHoje={lacos.totalVencendoHoje}
              aoAbrirHoje={() => setModalHojeAberto(true)}
              modoOrdem={prefs.modoOrdem}
              opcoesOrdem={OPCOES_MODO_ORDEM}
              aoMudarOrdem={prefs.escolherModoOrdem}
              tags={lacos.tagsEmUso}
              tagAtiva={tagAtiva}
              aoEscolherTag={setTagAtiva}
              rotuloAtalho={prefs.modoAtalho === 'barra' ? 'na barra' : 'flutuante'}
              aoConfigurarAtalho={recursos.widget ? () => setModalAtalhoAberto(true) : undefined}
              aoConectarIa={abrirConectarIa}
              somAtivo={prefs.somAtivo}
              aoAlternarSom={prefs.alternarSom}
              tema={prefs.tema}
              aoAlternarTema={prefs.alternarTema}
              itemExtra={
                recursos.autoUpdate ? (
                  <button
                    type="button"
                    onClick={atualizacao.verificarAgora}
                    disabled={atualizacao.verificando || atualizacao.instalando}
                    className="flex h-8 w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 text-left text-[13px] text-ink hover:bg-hover disabled:opacity-45"
                  >
                    <RefreshCw aria-hidden="true" className={`h-4 w-4 ${atualizacao.verificando ? 'animate-spin' : ''}`} />
                    Procurar atualização (v{atualizacao.versaoAtual})
                  </button>
                ) : undefined
              }
            />}
        </>
      )}

      <main className={`mx-auto max-w-6xl px-4 py-6 space-y-6 ${celular ? 'pb-32 celular:px-3 celular:pt-1' : 'min-[900px]:ps-64 min-[900px]:pe-6 min-[900px]:max-w-none'}`}>
        {tela === 'tags' ? (
          <Suspense fallback={null}>
            <PaginaTags
              lacos={lacos.todosLacos}
              tagAtiva={tagAtiva}
              aoEscolherTag={setTagAtiva}
              aoRenomear={lacos.renomearTag}
              aoApagar={lacos.apagarTag}
              aoVoltar={() => setTela('mural')}
              celular={celular}
            />
          </Suspense>
        ) : (
        <>
        {/* Faixa de aviso de quantos lembretes vencem hoje */}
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
          {transcricao.disponivel && (
            <Suspense fallback={null}>
              <OuvinteTextoACaminho atualizar={lacos.atualizar} />
            </Suspense>
          )}
          {celular && barraSelecao}
          <div className={celular && selecionando ? 'hidden' : undefined}>
          <CompositorLaco
            gatilhoFocoNovo={lacos.gatilhoFocoNovo}
            aoCriar={async (input) => {
              // Rascunho reaberto traz a própria pasta; sem ela, vale a pasta aberta.
              const novo = await lacos.criar({ pastaId: pastaNova, ...input }, prefs.somAtivo);
              return novo.id;
            }}
            pastaAtual={pastaNova}
            aoVerEntrada={() => setAba('entrada')}
            aoImportarImagem={lacos.importarImagem}
            aoSalvarRascunho={lacos.salvarRascunho}
            aoLimparRascunho={lacos.limparRascunho}
            transcricao={transcricao}
            tagsExistentes={tagsSugeridas}
          />
          </div>
        </div>

        {!celular && selecionando && barraSelecao}
        {!celular && !selecionando && (
          <div className="flex items-baseline gap-2 px-1">
            <h2 className="text-base font-semibold text-ink">{tituloVisao}</h2>
            <span className="text-[13px] text-ink-muted tabular-nums">{contagemVisao}</span>
          </div>
        )}

        {aba === 'ativo' ? (
          temAtivosNaVisao ? (
            <MuralOrdenavel
              fixados={lacos.ativosFixados}
              outros={lacos.ativosOutros}
              ordenavel={prefs.modoOrdem === 'manual'}
              aoMover={lacos.mover}
              aoMoverUmaPosicao={lacos.moverUmaPosicao}
              pastas={pastas.pastas}
              aoMoverParaPasta={async (id, pastaId) => {
                await lacos.atualizar({ id, pastaId });
              }}
              aoMudarAlvoPasta={setPastaAlvoArrasto}
              selecao={{ ids: selecao, aoMudar: setSelecao, circuloNoHover: !celular }}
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
        </>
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

      {modalConectarIaAberto && (
        <ModalConectarIa uid={contaIa?.uid} aoFechar={() => setModalConectarIaAberto(false)}
          aoEntrar={contaIa ? (gatilho) => { setModalConectarIaAberto(false); contaIa.aoEntrar(gatilho); } : undefined} />
      )}

      {modalAtalhoAberto && (
        <ModalConfigAtalho
          modoAtual={prefs.modoAtalho}
          tomAtual={prefs.tomAtalho}
          emTauri={prefs.emTauri}
          aoEscolherModo={prefs.escolherModoAtalho}
          aoEscolherTom={prefs.escolherTomAtalho}
          aparenciaAtual={prefs.aparenciaAtalho}
          aoEscolherAparencia={(a) => void prefs.escolherAparenciaAtalho(a)}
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
          aoExcluir={async () => {
            await lacos.excluir(lacoEditando.id);
            setLacoEditando(null);
          }}
          transcricao={transcricao}
          tagsExistentes={tagsSugeridas}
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
        <Suspense fallback={null}><BarraDesfazerToast
          laco={lacos.ultimoDesfeito}
          aoReamarrar={() =>
            lacos.ultimoDesfeito!.recorrencia
              ? void lacos.trazerAgendadoParaHoje(lacos.ultimoDesfeito!.id)
              : void lacos.reamarrar(lacos.ultimoDesfeito!.id, prefs.somAtivo)
          }
          aoDispensar={lacos.dispensarAvisoDesfeito}
        /></Suspense>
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
