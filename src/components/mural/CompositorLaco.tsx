import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type DragEvent,
  type FocusEvent,
  type KeyboardEvent,
} from 'react';
import {
  AlignLeft,
  Bell,
  CheckSquare,
  ImagePlus,
  Mic,
  Pin,
  Plus,
  Repeat,
  Trash2,
  X,
} from 'lucide-react';
import {
  lacoTemConteudoValido,
  OPCOES_RECORRENCIA,
  type CorFita,
  type ItemChecklist,
  type ModoConteudo,
  type NovoLacoInput,
  type RecorrenciaLaco,
} from '../../contracts/laco';
import { Botao } from '../ui/Botao';
import { useTelaEstreita } from '../../hooks/useTelaEstreita';
import { SeletorCorFita } from '../ui/SeletorCorFita';
import { ehArquivoDeAudio } from '../../contracts/transcricao';
import { TEXTO_PROVISORIO } from '../../contracts/textoACaminho';
import type { AudioEmMaos, UseTranscricao } from '../../hooks/useTranscricao';
import type { Rascunho } from '../../contracts/rascunho';
// O microfone só aparece com o compositor aberto e a conta logada: fica fora do boot.
const BotaoMicrofone = lazy(() => import('./MicrofoneCompositor').then((m) => ({ default: m.BotaoMicrofone })));
const StatusTranscricao = lazy(() => import('./MicrofoneCompositor').then((m) => ({ default: m.StatusTranscricao })));
const CotaRodape = lazy(() => import('./MicrofoneCompositor').then((m) => ({ default: m.CotaRodape })));
import { extrairHashtags, extrairTagsDoLaco, normalizarListaTags } from '../../contracts/tags';
import type { AchadoAplicado, CamposFala } from '../../contracts/achadosFala';
import { paraDatetimeLocal } from '../../contracts/laco';

// A linha "Entendi:" e a interpretação da fala só carregam quando a voz chega (orçamento de boot).
const EntendiFala = lazy(() => import('./EntendiFala').then((m) => ({ default: m.EntendiFala })));
// O campo de tags só aparece com o compositor aberto; carrega na primeira abertura.
const CampoTags = lazy(() => import('../ui/CampoTags').then((m) => ({ default: m.CampoTags })));
// Rascunhos (chip, lista, player, aviso e a loja em IndexedDB) carregam depois do primeiro paint.
const comRascunhos = () => import('./RascunhosCompositor');
const ChipRascunhos = lazy(() => comRascunhos().then((m) => ({ default: m.ChipRascunhos })));
const AvisoRascunhos = lazy(() => comRascunhos().then((m) => ({ default: m.AvisoRascunhos })));
const PlayerRascunho = lazy(() => comRascunhos().then((m) => ({ default: m.PlayerRascunho })));
const carregarFala = () =>
  Promise.all([import('../../contracts/interpretarVoz'), import('../../contracts/achadosFala')]);

interface CompositorLacoProps {
  gatilhoFocoNovo: number;
  /** Devolve o id do laço criado, para a transcrição na fila seguir para ele. */
  aoCriar: (input: NovoLacoInput) => Promise<string | void>;
  aoImportarImagem: (arquivo: File) => Promise<{ url: string; nome: string }>;
  aoSalvarRascunho: (input: NovoLacoInput) => void;
  aoLimparRascunho: () => void;
  /** Ausente ou indisponível: o microfone não aparece (sem conta logada). */
  transcricao?: UseTranscricao;
  /** Tags em uso no mural, sugeridas no campo de tags (T-3). */
  tagsExistentes?: string[];
  /** Pasta em que o laço novo nasce: vai junto quando o compositor vira rascunho. */
  pastaAtual?: string | null;
  /** "Ver" do aviso de rascunho que foi para a Entrada. */
  aoVerEntrada?: () => void;
}

function novoIdItem(): string {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `item-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function CompositorLaco({
  gatilhoFocoNovo,
  aoCriar,
  aoImportarImagem,
  aoSalvarRascunho,
  aoLimparRascunho,
  transcricao,
  tagsExistentes = [],
  pastaAtual = null,
  aoVerEntrada,
}: CompositorLacoProps) {
  const [expandido, setExpandido] = useState(gatilhoFocoNovo > 0);
  const [ultimoGatilho, setUltimoGatilho] = useState(gatilhoFocoNovo);
  const [titulo, setTitulo] = useState('');
  const [modo, setModo] = useState<ModoConteudo>('texto');
  const [texto, setTexto] = useState('');
  const [itens, setItens] = useState<ItemChecklist[]>([
    { id: novoIdItem(), texto: '', concluido: false },
  ]);
  const [corFita, setCorFita] = useState<CorFita>('carmim');
  const [fixado, setFixado] = useState(false);
  const [lembrarEm, setLembrarEm] = useState('');
  const [recorrencia, setRecorrencia] = useState<RecorrenciaLaco | null>(null);
  const [intervaloRecorrencia, setIntervaloRecorrencia] = useState(1);
  const [mostrarCampoData, setMostrarCampoData] = useState(false);
  const [imagemUrl, setImagemUrl] = useState<string | null>(null);
  const [imagemNome, setImagemNome] = useState<string | null>(null);
  const [arrastandoArquivo, setArrastandoArquivo] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [tags, setTags] = useState<string[]>([]);
  const [achadosFala, setAchadosFala] = useState<AchadoAplicado[]>([]);
  // Rascunho reaberto: id para atualizar ou tirar da lista, áudio ainda sem texto e a pasta dele.
  const [rascunhoId, setRascunhoId] = useState<string | null>(null);
  const [audioRascunho, setAudioRascunho] = useState<AudioEmMaos | null>(null);
  const [pastaRascunho, setPastaRascunho] = useState<string | null | undefined>(undefined);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputArquivoRef = useRef<HTMLInputElement | null>(null);
  const abrindoSeletorArquivoRef = useRef(false);
  const salvandoRef = useRef(false);
  const expandidoRef = useRef(expandido);
  const amarrarAoChegarRef = useRef(false);
  // O clique fora decide 120 ms depois: precisa do conteúdo e do salvar da renderização mais nova.
  const estadoAtualRef = useRef<{ temConteudo: boolean; amarrarAntes: boolean; salvar: () => Promise<void> }>({
    temConteudo: false,
    amarrarAntes: false,
    salvar: async () => undefined,
  });

  if (gatilhoFocoNovo !== ultimoGatilho) {
    setUltimoGatilho(gatilhoFocoNovo);
    if (!expandido) {
      setExpandido(true);
    }
  }

  useEffect(() => {
    if (gatilhoFocoNovo === 0) return;
    const campos = containerRef.current?.querySelectorAll<HTMLElement>('textarea, [data-captura-conteudo]');
    if (campos?.length) campos[campos.length - 1].focus();
  }, [gatilhoFocoNovo]);

  const microfone = transcricao?.disponivel ? transcricao : null;
  const celular = useTelaEstreita();

  const montarRascunho = (parcial?: Partial<NovoLacoInput>): NovoLacoInput => {
    const dataIso =
      parcial?.lembrarEm !== undefined
        ? parcial.lembrarEm
        : lembrarEm
          ? new Date(lembrarEm).toISOString()
          : null;
    return {
      titulo,
      modo,
      texto,
      itens,
      corFita,
      imagemUrl,
      imagemNome,
      fixado,
      lembrarEm: dataIso,
      recorrencia,
      intervaloRecorrencia,
      tags,
      ...(pastaRascunho !== undefined && { pastaId: pastaRascunho }),
      ...parcial,
    };
  };

  const camposFala = (): CamposFala => ({
    modo,
    texto,
    itens,
    lembrarEm: lembrarEm ? new Date(lembrarEm).toISOString() : null,
    tags,
  });

  const aplicarCamposFala = (campos: CamposFala) => {
    setModo(campos.modo);
    setTexto(campos.texto);
    setItens(campos.itens);
    setLembrarEm(paraDatetimeLocal(campos.lembrarEm));
    if (campos.lembrarEm) setMostrarCampoData(true);
    setTags(campos.tags);
    aoSalvarRascunho(montarRascunho(campos));
  };

  // Texto transcrito entra no compositor aberto para revisão e já vira rascunho (regra 6).
  // A interpretação (data, tag, lista) carrega sob demanda e aparece na linha "Entendi:".
  const campoTextoRef = useRef<HTMLTextAreaElement | null>(null);
  // Pronto: o cursor vai para o fim do texto, para continuar escrevendo depois do que foi ditado.
  const cursorNoFim = () =>
    window.requestAnimationFrame(() => {
      const campo = campoTextoRef.current;
      if (!campo) return;
      // Quem já clicou fora não tem o foco puxado de volta: o clique fora amarra o laço.
      const ativo = document.activeElement;
      if (ativo && ativo !== document.body && !containerRef.current?.contains(ativo)) return;
      campo.focus();
      campo.setSelectionRange(campo.value.length, campo.value.length);
    });

  const receberTranscricao = async (transcrito: string) => {
    if (!transcrito) return;
    const [{ interpretarFala }, { aplicarFala }] = await carregarFala();
    const { campos, aplicados } = aplicarFala(camposFala(), interpretarFala(transcrito, new Date()), novoIdItem);
    aplicarCamposFala(campos);
    if (aplicados.length) setAchadosFala((atuais) => [...atuais, ...aplicados]);
    // O dono clicou fora antes de o texto chegar: o laço é amarrado assim que o texto entra (regra 6).
    if (!expandidoRef.current) amarrarAoChegarRef.current = true;
    // O texto pode cair depois do pronto: o cursor acompanha o fim do que chegou.
    cursorNoFim();
  };

  const desfazerFala = async (achado: AchadoAplicado) => {
    const [, { desfazerAchado }] = await carregarFala();
    aplicarCamposFala(desfazerAchado(camposFala(), achado, novoIdItem));
    setAchadosFala((atuais) => atuais.filter((a) => a.id !== achado.id));
  };

  useEffect(() => {
    if (!microfone) return;
    microfone.registrarReceptor(expandido ? (t) => receberTranscricao(t) : null);
    return () => microfone.registrarReceptor(null);
  });

  const limparFormulario = () => {
    aoLimparRascunho();
    setTitulo('');
    setModo('texto');
    setTexto('');
    setItens([{ id: novoIdItem(), texto: '', concluido: false }]);
    setCorFita('carmim');
    setFixado(false);
    setLembrarEm('');
    setRecorrencia(null);
    setIntervaloRecorrencia(1);
    setMostrarCampoData(false);
    setImagemUrl(null);
    setImagemNome(null);
    setTags([]);
    setAchadosFala([]);
    setRascunhoId(null);
    setAudioRascunho(null);
    setPastaRascunho(undefined);
    setExpandido(false);
  };

  /** Campos para o rascunho: o que está na tela mais a pasta em que ele nasceria. */
  const camposDoRascunho = () => ({ pastaId: pastaAtual, ...montarRascunho() });

  // "Descartar" com conteúdo vira "Guardar rascunho": grava no IndexedDB e só então limpa (regra 6).
  const guardarComoRascunho = async () => {
    const { guardarRascunho } = await comRascunhos();
    await guardarRascunho({ id: rascunhoId, campos: camposDoRascunho(), audio: audioRascunho });
    limparFormulario();
  };

  const abrirRascunho = (r: Rascunho) => {
    const c = r.campos;
    setTitulo(c.titulo ?? '');
    setModo(c.modo ?? 'texto');
    setTexto(c.texto ?? '');
    setItens(c.itens?.length ? c.itens : [{ id: novoIdItem(), texto: '', concluido: false }]);
    setCorFita(c.corFita ?? 'carmim');
    setFixado(Boolean(c.fixado));
    setLembrarEm(paraDatetimeLocal(c.lembrarEm ?? null));
    setRecorrencia(c.recorrencia ?? null);
    setIntervaloRecorrencia(c.intervaloRecorrencia ?? 1);
    setMostrarCampoData(Boolean(c.lembrarEm || c.recorrencia));
    setImagemUrl(c.imagemUrl ?? null);
    setImagemNome(c.imagemNome ?? null);
    setTags(c.tags ?? []);
    setRascunhoId(r.id);
    setAudioRascunho(r.audio);
    setPastaRascunho(c.pastaId ?? null);
    setExpandido(true);
  };

  // Transcrição (ou envio) com erro: o áudio e o que está escrito viram rascunho para tentar depois.
  const etapaAtualVoz = microfone?.etapa.etapa;
  useEffect(() => {
    const audio = etapaAtualVoz === 'erro' ? microfone?.lerUltimoAudio?.() : null;
    if (!audio || audio === audioRascunho) return;
    setAudioRascunho(audio);
    void comRascunhos()
      .then((m) => m.guardarRascunho({ id: rascunhoId, campos: camposDoRascunho(), audio }))
      .then((r) => setRascunhoId(r.id));
    // Só a passagem para erro importa; o resto é lido da renderização em que ela aconteceu.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [etapaAtualVoz]);

  // Parar e transcrever (item 5): o laço sai sozinho quando o áudio chega à fila; o compositor fica livre já.
  const pararEmSegundoPlano = () => {
    const pararEAmarrar = microfone?.pararEAmarrar;
    if (!pararEAmarrar) return microfone?.parar();
    const campos = camposDoRascunho();
    const base = lacoTemConteudoValido(campos) ? campos : { ...campos, modo: 'texto' as const, texto: TEXTO_PROVISORIO };
    const laco = { ...base, ...extrairTagsDoLaco({ titulo: base.titulo ?? '', texto: base.texto ?? '', tags: base.tags ?? [] }) };
    void comRascunhos().then((m) =>
      m.vozEmSegundoPlano({ pararEAmarrar, campos, rascunhoId, audioAnterior: audioRascunho, amarrar: () => aoCriar(laco) }),
    );
    limparFormulario();
    setExpandido(true);
  };

  const rascunhoAtual = montarRascunho();
  const previaTags = normalizarListaTags([...extrairHashtags(titulo).tags, ...extrairHashtags(texto).tags]);
  // Com o áudio já na fila, amarrar não espera o texto: ele entra no laço quando chegar.
  const amarrarAntes = Boolean(microfone?.podeAmarrarAntes);
  const guardaRascunho = Boolean(audioRascunho) || lacoTemConteudoValido(rascunhoAtual);
  const podeSalvar = (amarrarAntes || lacoTemConteudoValido(rascunhoAtual)) && !salvando;
  const etapaVoz = microfone?.etapa.etapa ?? 'parado';
  // Fora de parado e pronto, o painel de voz ocupa o lugar do texto (ETAPAS_PAINEL_VOZ).
  const vozNoCampo = etapaVoz !== 'parado' && etapaVoz !== 'pronto';
  // Pronto: o trecho que acabou de cair fica marcado por 2 s.
  const [realceVoz, setRealceVoz] = useState(false);
  useEffect(() => {
    if (etapaVoz !== 'pronto') return;
    setAudioRascunho(null);
    setRealceVoz(true);
    cursorNoFim();
    const t = window.setTimeout(() => setRealceVoz(false), 2000);
    return () => window.clearTimeout(t);
  }, [etapaVoz]);

  const salvarLaco = async () => {
    // A ref barra o toque repetido que chega antes de a tela redesenhar o botão desabilitado.
    if (salvandoRef.current) return;
    const valido = lacoTemConteudoValido(rascunhoAtual);
    if ((!valido && !amarrarAntes) || salvando) {
      if (!valido && !amarrarAntes) {
        limparFormulario();
      }
      return;
    }
    salvandoRef.current = true;
    setSalvando(true);
    try {
      // Hashtags do título e do texto viram tags ao amarrar (T-2).
      const base = valido ? rascunhoAtual : { ...rascunhoAtual, modo: 'texto' as const, texto: TEXTO_PROVISORIO };
      const id = await aoCriar({ ...base, ...extrairTagsDoLaco({ titulo, texto: base.texto ?? '', tags }) });
      if (amarrarAntes && typeof id === 'string') microfone?.entregarAoLaco(id);
      // Rascunho reaberto e amarrado sai da lista (o áudio sem texto segue para a fila antes).
      if (rascunhoId) void comRascunhos().then((m) => m.aposAmarrar(rascunhoId, id, audioRascunho));
      limparFormulario();
    } finally {
      salvandoRef.current = false;
      setSalvando(false);
    }
  };

  expandidoRef.current = expandido;
  useEffect(() => {
    if (!amarrarAoChegarRef.current || !lacoTemConteudoValido(rascunhoAtual)) return;
    amarrarAoChegarRef.current = false;
    void salvarLaco();
  });

  estadoAtualRef.current = {
    temConteudo: lacoTemConteudoValido(rascunhoAtual),
    amarrarAntes,
    salvar: salvarLaco,
  };

  const anexarArquivo = async (arquivo: File | undefined) => {
    abrindoSeletorArquivoRef.current = false;
    if (arquivo && microfone && ehArquivoDeAudio(arquivo)) {
      microfone.enviarArquivo(arquivo);
      if (!expandido) setExpandido(true);
      return;
    }
    if (!arquivo || !arquivo.type.startsWith('image/')) return;
    const resultado = await aoImportarImagem(arquivo);
    setImagemUrl(resultado.url);
    setImagemNome(resultado.nome);
    aoSalvarRascunho(montarRascunho({ imagemUrl: resultado.url, imagemNome: resultado.nome }));
    if (!expandido) setExpandido(true);
  };

  const aoColar = (ev: ClipboardEvent<HTMLDivElement>) => {
    const lista = ev.clipboardData?.items;
    if (!lista) return;
    for (const item of Array.from(lista)) {
      if (item.type.startsWith('image/')) {
        const arq = item.getAsFile();
        if (arq) {
          ev.preventDefault();
          void anexarArquivo(arq);
          return;
        }
      }
    }
  };

  const aoSoltarArquivo = (ev: DragEvent<HTMLDivElement>) => {
    ev.preventDefault();
    setArrastandoArquivo(false);
    const arq = ev.dataTransfer.files?.[0];
    if (arq && (arq.type.startsWith('image/') || ehArquivoDeAudio(arq))) {
      void anexarArquivo(arq);
    }
  };

  const alternarModoConteudo = () => {
    if (modo === 'texto') {
      const linhas = texto
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
      const novosItens =
        linhas.length > 0
          ? linhas.map((l) => ({ id: novoIdItem(), texto: l, concluido: false }))
          : [{ id: novoIdItem(), texto: '', concluido: false }];
      setItens(novosItens);
      setModo('checklist');
      aoSalvarRascunho(montarRascunho({ modo: 'checklist', itens: novosItens }));
    } else {
      const juntado = itens
        .map((i) => i.texto.trim())
        .filter(Boolean)
        .join('\n');
      setTexto(juntado);
      setModo('texto');
      aoSalvarRascunho(montarRascunho({ modo: 'texto', texto: juntado }));
    }
  };

  // Padrao Google Keep: clicar fora do compositor salva automaticamente se houver conteudo!
  const aoPerderFocoContainer = (ev: FocusEvent<HTMLDivElement>) => {
    if (abrindoSeletorArquivoRef.current || salvando) return;
    const proximoAlvo = ev.relatedTarget as Node | null;
    if (proximoAlvo && containerRef.current?.contains(proximoAlvo)) {
      return;
    }
    setTimeout(() => {
      if (abrindoSeletorArquivoRef.current) return;
      const ativoAgora = typeof document !== 'undefined' ? document.activeElement : null;
      if (ativoAgora && containerRef.current?.contains(ativoAgora)) {
        return;
      }
      // Lê o estado da renderização mais recente: o texto da voz pode ter caído depois do clique fora.
      const atual = estadoAtualRef.current;
      if (atual.temConteudo || atual.amarrarAntes) {
        void atual.salvar();
      } else {
        setExpandido(false);
      }
    }, 120);
  };

  const aoTeclarNoCompositor = (ev: KeyboardEvent<HTMLDivElement>) => {
    if ((ev.ctrlKey || ev.metaKey) && ev.key === 'Enter' && podeSalvar) {
      ev.preventDefault();
      void salvarLaco();
    } else if (ev.key === 'Escape' && microfone?.etapa.etapa === 'gravando') {
      // A-3: com o microfone ligado, Esc só descarta a gravação; o compositor fica aberto e nada é salvo.
      ev.preventDefault();
      ev.stopPropagation();
      microfone.cancelar();
    } else if (ev.key === 'Escape') {
      // Padrao Google Keep: Esc fecha e salva o que foi digitado (nunca descarta!)
      ev.preventDefault();
      void salvarLaco();
    }
  };

  return (
    <div
      ref={containerRef}
      onBlur={aoPerderFocoContainer}
      onPaste={aoColar}
      onDragOver={(ev) => {
        ev.preventDefault();
        setArrastandoArquivo(true);
      }}
      onDragLeave={() => setArrastandoArquivo(false)}
      onDrop={aoSoltarArquivo}
      onKeyDown={aoTeclarNoCompositor}
      style={{
        backgroundColor: expandido ? `var(--fita-${corFita}-bg)` : 'var(--bg-panel)',
        borderColor: arrastandoArquivo
          ? 'var(--brand-primary)'
          : expandido
            ? `var(--fita-${corFita}-borda)`
            : 'var(--border-subtle)',
        boxShadow: expandido ? 'var(--shadow-elevated)' : 'var(--shadow-card)',
      }}
      className="mx-auto w-full max-w-2xl rounded-2xl border transition-all overflow-hidden"
    >
      <input
        ref={inputArquivoRef}
        type="file"
        accept={microfone ? 'image/*,audio/*' : 'image/*'}
        className="hidden"
        onChange={(ev) => {
          void anexarArquivo(ev.target.files?.[0]);
          ev.target.value = '';
        }}
      />

      {!expandido ? (
        <div className="flex h-13 items-center justify-between gap-2 px-4 celular:h-12 celular:pl-4 celular:pr-0.5">
          <button
            type="button"
            onClick={() => setExpandido(true)}
            className="flex h-full min-w-0 flex-1 items-center truncate text-left text-sm font-medium text-ink-muted hover:text-ink cursor-text celular:text-base celular:font-normal"
          >
            Amarrar um laço…
          </button>
          <Suspense fallback={null}>
            <ChipRascunhos celular={celular} aoAbrir={abrirRascunho} />
          </Suspense>
          <div className="flex items-center gap-1">
            <Botao
              variante="fantasma"
              apenasIcone
              title="Nova lista de itens"
              aria-label="Nova lista de itens"
              onClick={() => {
                setModo('checklist');
                setExpandido(true);
              }}
            >
              <CheckSquare className="h-4 w-4" />
            </Botao>
            <Botao
              variante="fantasma"
              apenasIcone
              title="Criar laço com imagem"
              aria-label="Criar laço com imagem"
              onClick={() => {
                abrindoSeletorArquivoRef.current = true;
                inputArquivoRef.current?.click();
              }}
            >
              <ImagePlus className="h-4 w-4" />
            </Botao>
            {celular && microfone && (
              <Botao
                variante="primario"
                apenasIcone
                aria-label="Ditar um laço"
                onClick={() => {
                  setExpandido(true);
                  microfone.gravar();
                }}
              >
                <Mic className="h-5 w-5" />
              </Botao>
            )}
          </div>
        </div>
      ) : (
        <div className="flex flex-col">

          {imagemUrl && (
            <div className="relative border-b border-border-subtle bg-subtle/50">
              <img
                src={imagemUrl}
                alt={imagemNome ?? 'Imagem anexada ao laço'}
                className="max-h-60 w-full object-cover"
              />
              <div className="absolute top-2.5 right-2.5">
                <Botao
                  variante="suave"
                  apenasIcone
                  aria-label="Remover imagem"
                  title="Remover imagem"
                  onClick={() => {
                    setImagemUrl(null);
                    setImagemNome(null);
                    aoSalvarRascunho(montarRascunho({ imagemUrl: null, imagemNome: null }));
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Botao>
              </div>
            </div>
          )}

          <div className="p-4 space-y-3">
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={titulo}
                onChange={(ev) => {
                  const v = ev.target.value;
                  setTitulo(v);
                  aoSalvarRascunho(montarRascunho({ titulo: v }));
                }}
                placeholder="Título (opcional)"
                className="w-full bg-transparent text-sm font-semibold text-ink placeholder:text-ink-muted focus:outline-none"
              />
              <Botao
                variante={fixado ? 'primario' : 'fantasma'}
                apenasIcone
                aria-label={fixado ? 'Desafixar do topo' : 'Fixar laço no topo'}
                title={fixado ? 'Fixado no topo' : 'Fixar no topo'}
                onClick={() => {
                  const prox = !fixado;
                  setFixado(prox);
                  aoSalvarRascunho(montarRascunho({ fixado: prox }));
                }}
              >
                <Pin className="h-4 w-4" />
              </Botao>
            </div>

            {microfone && vozNoCampo ? (
              <Suspense fallback={null}>
                <StatusTranscricao
                  etapa={microfone.etapa}
                  nivel={microfone.nivel}
                  celular={celular}
                  aoParar={pararEmSegundoPlano}
                  aoTentarDeNovo={microfone.tentarDeNovo}
                  aoDispensar={microfone.cancelar}
                  cota={microfone.cota}
                />
              </Suspense>
            ) : modo === 'texto' ? (
              <textarea
                ref={campoTextoRef}
                autoFocus
                rows={3}
                value={texto}
                onChange={(ev) => {
                  const v = ev.target.value;
                  setTexto(v);
                  aoSalvarRascunho(montarRascunho({ texto: v }));
                }}
                placeholder="O que você não quer esquecer? (Ctrl+V cola print · salva automático)"
                className={`w-full resize-none rounded-md text-sm text-ink placeholder:text-ink-muted focus:outline-none leading-relaxed ${realceVoz ? 'realce-voz' : 'bg-transparent'}`}
              />
            ) : (
              <div className="space-y-1.5">
                {itens.map((item, idx) => (
                  <div key={item.id} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      aria-label={item.texto || 'Item sem texto'}
                      checked={item.concluido}
                      onChange={() => {
                        const prox = itens.map((it) =>
                          it.id === item.id ? { ...it, concluido: !it.concluido } : it
                        );
                        setItens(prox);
                        aoSalvarRascunho(montarRascunho({ itens: prox }));
                      }}
                      className="h-4 w-4 rounded accent-brand cursor-pointer"
                    />
                    <input
                      autoFocus={idx === itens.length - 1}
                      data-captura-conteudo
                      type="text"
                      value={item.texto}
                      onChange={(ev) => {
                        const prox = itens.map((it) =>
                          it.id === item.id ? { ...it, texto: ev.target.value } : it
                        );
                        setItens(prox);
                        aoSalvarRascunho(montarRascunho({ itens: prox }));
                      }}
                      onKeyDown={(ev) => {
                        if (ev.key === 'Enter') {
                          ev.preventDefault();
                          const novo = { id: novoIdItem(), texto: '', concluido: false };
                          const copia = [...itens];
                          copia.splice(idx + 1, 0, novo);
                          setItens(copia);
                        } else if (
                          ev.key === 'Backspace' &&
                          item.texto === '' &&
                          itens.length > 1
                        ) {
                          ev.preventDefault();
                          const prox = itens.filter((it) => it.id !== item.id);
                          setItens(prox);
                          aoSalvarRascunho(montarRascunho({ itens: prox }));
                        }
                      }}
                      placeholder="Item da lista..."
                      className={`w-full bg-transparent text-sm focus:outline-none ${
                        item.concluido ? 'line-through text-ink-muted' : 'text-ink'
                      }`}
                    />
                    {itens.length > 1 && (
                      <Botao
                        variante="fantasma"
                        apenasIcone
                        aria-label="Remover item"
                        onClick={() => {
                          const prox = itens.filter((it) => it.id !== item.id);
                          setItens(prox);
                          aoSalvarRascunho(montarRascunho({ itens: prox }));
                        }}
                      >
                        <X className="h-3.5 w-3.5" />
                      </Botao>
                    )}
                  </div>
                ))}
                <Botao
                  variante="fantasma"
                  onClick={() =>
                    setItens([...itens, { id: novoIdItem(), texto: '', concluido: false }])
                  }
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Adicionar item</span>
                </Botao>
              </div>
            )}

            {audioRascunho && !vozNoCampo && (
              <Suspense fallback={null}>
                <PlayerRascunho
                  audio={audioRascunho}
                  aoTranscrever={microfone?.transcreverAudio && (() => microfone.transcreverAudio?.(audioRascunho))}
                />
              </Suspense>
            )}

            {achadosFala.length > 0 && (
            <Suspense fallback={null}>
              <EntendiFala achados={achadosFala} aoDesfazer={(a) => void desfazerFala(a)} aoDispensar={() => setAchadosFala([])} />
            </Suspense>
          )}

            <Suspense fallback={<div className="h-8" />}>
            <CampoTags
              tags={tags}
              previa={previaTags}
              existentes={tagsExistentes}
              aoMudar={(prox) => {
                setTags(prox);
                aoSalvarRascunho(montarRascunho({ tags: prox }));
              }}
            />
            </Suspense>

            {mostrarCampoData && (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border-subtle bg-panel/80 px-3 py-2">
                <Bell className="h-3.5 w-3.5 text-brand-texto" />
                <span className="text-xs font-medium text-ink-secondary">Avisar em:</span>
                <input
                  type="datetime-local"
                  value={lembrarEm}
                  onChange={(ev) => {
                    const v = ev.target.value;
                    setLembrarEm(v);
                    aoSalvarRascunho(
                      montarRascunho({ lembrarEm: v ? new Date(v).toISOString() : null })
                    );
                  }}
                  className="h-8 rounded-lg border border-border-subtle bg-panel px-2 text-xs text-ink focus:outline-none focus:border-brand"
                />

                <Repeat className="ml-1 h-3.5 w-3.5 text-ink-muted" />
                <select
                  aria-label="Frequência de repetição"
                  value={recorrencia ?? ''}
                  onChange={(ev) => {
                    const nova = (ev.target.value || null) as RecorrenciaLaco | null;
                    setRecorrencia(nova);
                    aoSalvarRascunho(montarRascunho({ recorrencia: nova }));
                  }}
                  className="h-8 rounded-lg border border-border-subtle bg-panel px-2 text-xs text-ink focus:outline-none focus:border-brand"
                >
                  <option value="">Sem repetição</option>
                  {OPCOES_RECORRENCIA.map((op) => (
                    <option key={op.id} value={op.id}>
                      {op.rotulo}
                    </option>
                  ))}
                </select>

                {(recorrencia === 'intervalo-horas' || recorrencia === 'intervalo-dias') && (
                  <input
                    type="number"
                    min={1}
                    max={365}
                    value={intervaloRecorrencia}
                    onChange={(ev) => {
                      const num = Math.max(1, Number.parseInt(ev.target.value, 10) || 1);
                      setIntervaloRecorrencia(num);
                      aoSalvarRascunho(montarRascunho({ intervaloRecorrencia: num }));
                    }}
                    aria-label="Intervalo da recorrência"
                    className="h-8 w-16 rounded-lg border border-border-subtle bg-panel px-2 text-xs text-ink focus:outline-none focus:border-brand"
                  />
                )}

                {(lembrarEm || recorrencia) && (
                  <Botao
                    variante="fantasma"
                    apenasIcone
                    aria-label="Limpar lembrete e recorrência"
                    onClick={() => {
                      setLembrarEm('');
                      setRecorrencia(null);
                      setIntervaloRecorrencia(1);
                      setMostrarCampoData(false);
                      aoSalvarRascunho(
                        montarRascunho({
                          lembrarEm: null,
                          recorrencia: null,
                          intervaloRecorrencia: 1,
                        })
                      );
                    }}
                  >
                    <X className="h-3.5 w-3.5" />
                  </Botao>
                )}
              </div>
            )}

            {microfone && !vozNoCampo && (
              <Suspense fallback={null}>
              <StatusTranscricao
                etapa={microfone.etapa}
                aoTentarDeNovo={microfone.tentarDeNovo}
                aoDispensar={microfone.dispensar}
                cota={microfone.cota}
              />
              </Suspense>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-border-subtle/70">
              <div className="flex flex-wrap items-center gap-1.5">
                <SeletorCorFita
                  valor={corFita}
                  aoMudar={(novaCor) => {
                    setCorFita(novaCor);
                    aoSalvarRascunho(montarRascunho({ corFita: novaCor }));
                  }}
                />

                <Botao
                  variante="fantasma"
                  onClick={alternarModoConteudo}
                  title={modo === 'texto' ? 'Converter em checklist' : 'Converter em texto'}
                >
                  {modo === 'texto' ? (
                    <>
                      <CheckSquare className="h-3.5 w-3.5" />
                      <span>Checklist</span>
                    </>
                  ) : (
                    <>
                      <AlignLeft className="h-3.5 w-3.5" />
                      <span>Texto</span>
                    </>
                  )}
                </Botao>

                <Botao
                  variante="fantasma"
                  onClick={() => {
                    abrindoSeletorArquivoRef.current = true;
                    inputArquivoRef.current?.click();
                  }}
                  title="Anexar imagem ou foto"
                >
                  <ImagePlus className="h-3.5 w-3.5" />
                  <span>Imagem</span>
                </Botao>

                {microfone && (
                  <Suspense fallback={null}>
                  <BotaoMicrofone
                    etapa={microfone.etapa}
                    nivel={microfone.nivel}
                    cota={microfone.cota}
                    aoCancelar={microfone.cancelar}
                    aoGravar={() => {
                      if (!expandido) setExpandido(true);
                      microfone.gravar();
                    }}
                    aoParar={microfone.parar}
                  />
                  </Suspense>
                )}

                <Botao
                  variante={lembrarEm || recorrencia ? 'primario' : 'suave'}
                  onClick={() => setMostrarCampoData(!mostrarCampoData)}
                  title="Definir horário ou repetição automática"
                >
                  <Bell className="h-3.5 w-3.5" />
                  <span>Horário / Repetir</span>
                </Botao>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {/* No erro da voz, Descartar larga só o áudio e devolve o campo de texto. */}
                <Botao
                  variante="fantasma"
                  onClick={etapaVoz === 'erro' && microfone ? microfone.dispensar : guardaRascunho ? () => void guardarComoRascunho() : limparFormulario}
                >
                  {etapaVoz !== 'erro' && guardaRascunho ? 'Guardar rascunho' : 'Descartar'}
                </Botao>
                <Botao variante="primario" disabled={!podeSalvar} onClick={() => void salvarLaco()}>
                  Amarrar laço
                </Botao>
                {microfone?.cota && (
                  <Suspense fallback={null}>
                    <CotaRodape cota={microfone.cota} />
                  </Suspense>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
      <Suspense fallback={null}>
        <AvisoRascunhos aoVer={aoVerEntrada} />
      </Suspense>
    </div>
  );
}
