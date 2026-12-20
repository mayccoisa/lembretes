import { lazy, Suspense, useEffect, useRef, useState, type ClipboardEvent } from 'react';
import {
  AlignLeft,
  Bell,
  CheckSquare,
  ImagePlus,
  Pin,
  Plus,
  Repeat,
  X,
} from 'lucide-react';
import {
  OPCOES_RECORRENCIA,
  type AtualizarLacoInput,
  type CorFita,
  type ItemChecklist,
  type Laco,
  type ModoConteudo,
  type RecorrenciaLaco,
} from '../../contracts/laco';
import { Botao } from '../ui/Botao';
import { BotaoExcluirConfirmando } from './BotaoExcluirConfirmando';
import { SeletorCorFita } from '../ui/SeletorCorFita';
import { Seletor } from '../ui/Seletor';
import type { Pasta } from '../../contracts/pastas';
import type { UseTranscricao } from '../../hooks/useTranscricao';
import { BotaoMicrofone, StatusTranscricao } from './MicrofoneCompositor';
import { CampoTags } from '../ui/CampoTags';
import { extrairHashtags, extrairTagsDoLaco, normalizarListaTags } from '../../contracts/tags';
import type { AchadoAplicado, CamposFala } from '../../contracts/achadosFala';
import { paraDatetimeLocal } from '../../contracts/laco';

// A linha "Entendi:" e a interpretação da fala só carregam quando a voz chega (orçamento de boot).
const EntendiFala = lazy(() => import('./EntendiFala').then((m) => ({ default: m.EntendiFala })));
const carregarFala = () =>
  Promise.all([import('../../contracts/interpretarVoz'), import('../../contracts/achadosFala')]);

interface ModalEditarLacoProps {
  laco: Laco;
  aoSalvar: (input: AtualizarLacoInput) => Promise<void>;
  aoImportarImagem: (arquivo: File) => Promise<{ url: string; nome: string }>;
  aoFechar: () => void;
  /** Exclui o laço e fecha o modal sem salvar. */
  aoExcluir?: () => Promise<void>;
  /** Microfone do mural (A-4). Com o modal aberto, o texto transcrito vem para cá. */
  transcricao?: UseTranscricao;
  /** Tags em uso no mural, sugeridas no campo de tags (T-3). */
  tagsExistentes?: string[];
  /** Pastas do mural; com elas o modal mostra o campo Pasta e salva a escolha junto. */
  pastas?: ReadonlyArray<Pick<Pasta, 'id' | 'nome'>>;
}

function novoIdItem(): string {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `item-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function ModalEditarLaco({
  laco,
  aoSalvar,
  aoImportarImagem,
  aoFechar,
  aoExcluir,
  transcricao,
  tagsExistentes = [],
  pastas,
}: ModalEditarLacoProps) {
  const [pastaId, setPastaId] = useState<string | null>(laco.pastaId ?? null);
  const [titulo, setTitulo] = useState(laco.titulo);
  const [modo, setModo] = useState<ModoConteudo>(laco.modo);
  const [texto, setTexto] = useState(laco.texto);
  const [itens, setItens] = useState<ItemChecklist[]>(
    laco.itens.length > 0 ? laco.itens : [{ id: novoIdItem(), texto: '', concluido: false }]
  );
  const [corFita, setCorFita] = useState<CorFita>(laco.corFita);
  const [fixado, setFixado] = useState(laco.fixado);
  // Ao fechar, o foco volta para quem abriu o laço (no celular, o título do cartão).
  useEffect(() => {
    const anterior = document.activeElement;
    return () => {
      if (anterior instanceof HTMLElement && anterior.isConnected) anterior.focus();
    };
  }, []);
  const [lembrarEm, setLembrarEm] = useState(paraDatetimeLocal(laco.lembrarEm));
  const [recorrencia, setRecorrencia] = useState<RecorrenciaLaco | null>(laco.recorrencia);
  const [intervaloRecorrencia, setIntervaloRecorrencia] = useState(laco.intervaloRecorrencia || 1);
  const [imagemUrl, setImagemUrl] = useState<string | null>(laco.imagemUrl);
  const [imagemNome, setImagemNome] = useState<string | null>(laco.imagemNome);
  const [tags, setTags] = useState<string[]>(laco.tags ?? []);
  const [achadosFala, setAchadosFala] = useState<AchadoAplicado[]>([]);
  const inputArquivoRef = useRef<HTMLInputElement | null>(null);
  const microfone = transcricao?.disponivel ? transcricao : null;
  const gravando = microfone?.etapa.etapa === 'gravando';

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
    setTags(campos.tags);
  };

  // Texto transcrito passa pela interpretação (data, tag, lista) e entra como no compositor.
  const receberTranscricao = async (transcrito: string) => {
    if (!transcrito) return;
    const [{ interpretarFala }, { aplicarFala }] = await carregarFala();
    const { campos, aplicados } = aplicarFala(camposFala(), interpretarFala(transcrito, new Date()), novoIdItem);
    aplicarCamposFala(campos);
    if (aplicados.length) setAchadosFala((atuais) => [...atuais, ...aplicados]);
  };

  const desfazerFala = async (achado: AchadoAplicado) => {
    const [, { desfazerAchado }] = await carregarFala();
    aplicarCamposFala(desfazerAchado(camposFala(), achado, novoIdItem));
    setAchadosFala((atuais) => atuais.filter((x) => x.id !== achado.id));
  };

  const receberRef = useRef(receberTranscricao);
  receberRef.current = receberTranscricao;

  // Enquanto o modal está aberto ele é o receptor ativo; ao fechar, o compositor volta a receber.
  const assumirReceptor = microfone?.assumirReceptor;
  useEffect(() => {
    if (!assumirReceptor) return;
    return assumirReceptor((t) => void receberRef.current(t));
  }, [assumirReceptor]);

  const anexarArquivo = async (arquivo: File | undefined) => {
    if (!arquivo || !arquivo.type.startsWith('image/')) return;
    const res = await aoImportarImagem(arquivo);
    setImagemUrl(res.url);
    setImagemNome(res.nome);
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

  const previaTags = normalizarListaTags([...extrairHashtags(titulo).tags, ...extrairHashtags(texto).tags]);

  const salvarFechar = async () => {
    // Hashtags do título e do texto viram tags ao salvar (T-2).
    const comTags = extrairTagsDoLaco({ titulo, texto, tags });
    await aoSalvar({
      id: laco.id,
      titulo: comTags.titulo,
      modo,
      texto: comTags.texto,
      tags: comTags.tags,
      itens: itens.filter((i) => i.texto.trim().length > 0),
      corFita,
      fixado,
      imagemUrl,
      imagemNome,
      lembrarEm: lembrarEm ? new Date(lembrarEm).toISOString() : null,
      recorrencia,
      intervaloRecorrencia,
      ...(pastas ? { pastaId } : {}),
    });
    aoFechar();
  };

  return (
    <div
      onClick={() => void salvarFechar()}
      onKeyDown={(ev) => {
        if (ev.key === 'Escape' && gravando) {
          // A-3: Esc durante a gravação só descarta o áudio; o modal fica aberto.
          ev.preventDefault();
          ev.stopPropagation();
          microfone?.cancelar();
        } else if (ev.key === 'Escape') {
          ev.preventDefault();
          void salvarFechar();
        }
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-overlay p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Editar laço"
    >
      <div
        onClick={(ev) => ev.stopPropagation()}
        onPaste={aoColar}
        style={{
          backgroundColor: `var(--fita-${corFita}-bg)`,
          borderColor: `var(--fita-${corFita}-borda)`,
          boxShadow: 'var(--shadow-elevated)',
        }}
        className="w-full max-w-xl rounded-2xl border overflow-hidden"
      >

        <input
          ref={inputArquivoRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(ev) => {
            void anexarArquivo(ev.target.files?.[0]);
            ev.target.value = '';
          }}
        />

        {imagemUrl && (
          <div className="relative border-b border-border-subtle bg-subtle">
            <img
              src={imagemUrl}
              alt={imagemNome ?? 'Imagem do laço'}
              className="max-h-64 w-full object-cover"
            />
            <div className="absolute top-2.5 right-2.5">
              <Botao
                variante="suave"
                apenasIcone
                aria-label="Remover imagem"
                onClick={() => {
                  setImagemUrl(null);
                  setImagemNome(null);
                }}
              >
                <X className="h-3.5 w-3.5" />
              </Botao>
            </div>
          </div>
        )}

        <div className="p-5 space-y-3">
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={titulo}
              onChange={(ev) => setTitulo(ev.target.value)}
              placeholder="Título da lembrança"
              className="w-full bg-transparent text-base font-semibold text-ink placeholder:text-ink-muted focus:outline-none"
            />
            <Botao
              variante={fixado ? 'primario' : 'fantasma'}
              apenasIcone
              aria-pressed={fixado}
              aria-label={fixado ? 'Desafixar' : 'Fixar no topo'}
              title={fixado ? 'Desafixar' : 'Fixar no topo'}
              onClick={() => setFixado(!fixado)}
            >
              <Pin className="h-4 w-4" />
            </Botao>
          </div>

          {modo === 'texto' ? (
            <textarea
              rows={5}
              value={texto}
              onChange={(ev) => setTexto(ev.target.value)}
              placeholder="Escreva sua lembrança..."
              className="w-full resize-none bg-transparent text-sm text-ink placeholder:text-ink-muted focus:outline-none leading-relaxed"
            />
          ) : (
            <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
              {itens.map((item) => (
                <div key={item.id} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    aria-label={item.texto || 'Item sem texto'}
                    checked={item.concluido}
                    onChange={() =>
                      setItens(
                        itens.map((it) =>
                          it.id === item.id ? { ...it, concluido: !it.concluido } : it
                        )
                      )
                    }
                    className="h-4 w-4 rounded accent-brand cursor-pointer"
                  />
                  <input
                    type="text"
                    value={item.texto}
                    onChange={(ev) =>
                      setItens(
                        itens.map((it) =>
                          it.id === item.id ? { ...it, texto: ev.target.value } : it
                        )
                      )
                    }
                    placeholder="Item..."
                    className={`w-full bg-transparent text-sm focus:outline-none ${
                      item.concluido ? 'line-through text-ink-muted' : 'text-ink'
                    }`}
                  />
                  <Botao
                    variante="fantasma"
                    apenasIcone
                    aria-label="Remover item"
                    onClick={() => setItens(itens.filter((it) => it.id !== item.id))}
                  >
                    <X className="h-3.5 w-3.5" />
                  </Botao>
                </div>
              ))}
              <Botao
                variante="fantasma"
                onClick={() =>
                  setItens([...itens, { id: novoIdItem(), texto: '', concluido: false }])
                }
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Novo item</span>
              </Botao>
            </div>
          )}

          {achadosFala.length > 0 && (
            <Suspense fallback={null}>
              <EntendiFala achados={achadosFala} aoDesfazer={(a) => void desfazerFala(a)} aoDispensar={() => setAchadosFala([])} />
            </Suspense>
          )}

          <CampoTags tags={tags} previa={previaTags} existentes={tagsExistentes} aoMudar={setTags} />

          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border-subtle bg-panel/75 px-3 py-2">
            <Bell className="h-3.5 w-3.5 text-brand-texto" />
            <span className="text-xs font-medium text-ink-secondary">Lembrar em:</span>
            <input
              type="datetime-local"
              value={lembrarEm}
              onChange={(ev) => setLembrarEm(ev.target.value)}
              className="h-8 rounded-lg border border-border-subtle bg-panel px-2 text-xs text-ink focus:outline-none focus:border-brand"
            />

            <Repeat className="ml-1 h-3.5 w-3.5 text-ink-muted" />
            <select
              aria-label="Frequência de repetição"
              value={recorrencia ?? ''}
              onChange={(ev) =>
                setRecorrencia((ev.target.value || null) as RecorrenciaLaco | null)
              }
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
                onChange={(ev) =>
                  setIntervaloRecorrencia(Math.max(1, Number.parseInt(ev.target.value, 10) || 1))
                }
                aria-label="Intervalo da recorrência"
                className="h-8 w-16 rounded-lg border border-border-subtle bg-panel px-2 text-xs text-ink focus:outline-none focus:border-brand"
              />
            )}

            {(lembrarEm || recorrencia) && (
              <Botao
                variante="fantasma"
                apenasIcone
                aria-label="Limpar data e recorrência"
                onClick={() => {
                  setLembrarEm('');
                  setRecorrencia(null);
                  setIntervaloRecorrencia(1);
                }}
              >
                <X className="h-3.5 w-3.5" />
              </Botao>
            )}
          </div>

          {pastas && (
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-ink-secondary celular:text-sm">Pasta</span>
              <Seletor
                rotulo="Pasta"
                valor={pastaId ?? 'sem-pasta'}
                abrirParaCima
                opcoes={[
                  { valor: 'sem-pasta', rotulo: 'Sem pasta' },
                  ...pastas.map((pasta) => ({ valor: pasta.id, rotulo: pasta.nome })),
                ]}
                aoEscolher={(valor) => setPastaId(valor === 'sem-pasta' ? null : valor)}
              />
            </div>
          )}

          {microfone && (
            <StatusTranscricao
              etapa={microfone.etapa}
              nivel={microfone.nivel}
              aoParar={microfone.parar}
              aoTentarDeNovo={microfone.tentarDeNovo}
              aoDispensar={microfone.dispensar}
              cota={microfone.cota}
            />
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border-subtle/70">
            <div className="flex flex-wrap items-center gap-1.5">
              <SeletorCorFita valor={corFita} aoMudar={setCorFita} />
              <Botao
                variante="fantasma"
                onClick={() => setModo(modo === 'texto' ? 'checklist' : 'texto')}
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
              <Botao variante="fantasma" onClick={() => inputArquivoRef.current?.click()}>
                <ImagePlus className="h-3.5 w-3.5" />
                <span>Imagem</span>
              </Botao>
              {microfone && (
                <BotaoMicrofone
                  etapa={microfone.etapa}
                  nivel={microfone.nivel}
                  cota={microfone.cota}
                  aoGravar={microfone.gravar}
                  aoParar={microfone.parar}
                  aoCancelar={microfone.cancelar}
                />
              )}
            </div>

            <div className="flex items-center gap-1.5">
              {aoExcluir && <BotaoExcluirConfirmando comRotulo aoExcluir={aoExcluir} />}
              <Botao variante="fantasma" onClick={aoFechar}>
                Descartar
              </Botao>
              <Botao variante="primario" onClick={() => void salvarFechar()}>
                Salvar laço
              </Botao>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
