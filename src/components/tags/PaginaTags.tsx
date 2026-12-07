import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Hash, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import {
  chaveTag,
  listarTagsDaPagina,
  MENSAGEM_ERRO_NOME_TAG,
  validarNovaTag,
  type ItemTagPagina,
} from '../../contracts/cadastroTags';
import { estiloDaTag, corDaTag } from '../../contracts/corTag';
import { buscarIconesTag, rotuloIconeTag } from '../../contracts/iconesTag';
import { CORES_FITA } from '../../contracts/laco';
import { normalizarTag } from '../../contracts/tagBase';
import { acoesCadastroTags } from '../../hooks/acoesCadastroTags';
import { useCadastroTags } from '../../hooks/useCadastroTags';
import { Botao } from '../ui/Botao';
import { CampoTexto } from '../ui/CampoTexto';
import { MAPA_ICONES_TAG } from './mapaIconesTag';

export interface PaginaTagsProps {
  lacos: ReadonlyArray<{ tags: ReadonlyArray<string> }>;
  tagAtiva: string | null;
  aoEscolherTag: (tag: string | null) => void;
  aoRenomear: (de: string, para: string) => unknown;
  aoApagar: (tag: string) => unknown;
  aoVoltar: () => void;
  celular: boolean;
}

const totalTexto = (total: number) => (total === 0 ? 'Nenhum laço ainda' : total === 1 ? '1 laço' : `${total} laços`);

function Ladrilho({ item }: { item: Pick<ItemTagPagina, 'nome' | 'icone'> }) {
  const Icone = item.icone ? MAPA_ICONES_TAG[item.icone] : undefined;
  return (
    <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border" style={estiloDaTag(item.nome)}>
      {Icone ? <Icone className="h-4 w-4" /> : <Hash className="h-4 w-4" />}
    </span>
  );
}

/** Página "Tags": lista da mais usada para a menos usada e editor de nome e ícone. */
export default function PaginaTags({ lacos, tagAtiva, aoEscolherTag, aoRenomear, aoApagar, aoVoltar, celular }: PaginaTagsProps) {
  const { cadastro } = useCadastroTags();
  const itens = useMemo(() => listarTagsDaPagina(lacos, cadastro), [lacos, cadastro]);
  const [busca, setBusca] = useState('');
  const [selecionada, setSelecionada] = useState<string | null>(null);
  const [criando, setCriando] = useState(false);
  const [nomeNovo, setNomeNovo] = useState('');
  const [erroNovo, setErroNovo] = useState<string | null>(null);
  const [confirmarApagar, setConfirmarApagar] = useState<string | null>(null);
  const [nomeEdicao, setNomeEdicao] = useState('');
  const [fusao, setFusao] = useState<string | null>(null);
  const [buscaIcone, setBuscaIcone] = useState('');
  const campoNome = useRef<HTMLInputElement>(null);

  const visiveis = useMemo(() => {
    const termo = chaveTag(busca);
    return termo ? itens.filter((item) => item.chave.includes(termo)) : itens;
  }, [itens, busca]);
  const atual = itens.find((item) => item.chave === selecionada) ?? (celular ? undefined : itens[0]);
  const totalComTag = lacos.filter((laco) => laco.tags.length > 0).length;

  useEffect(() => {
    setNomeEdicao(atual?.nome ?? '');
    setFusao(null);
  }, [atual?.chave, atual?.nome]);

  useEffect(() => {
    const aoTeclar = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape' || ev.defaultPrevented) return;
      if ((ev.target as HTMLElement | null)?.tagName === 'INPUT') return;
      if (confirmarApagar) setConfirmarApagar(null);
      else if (celular && selecionada) setSelecionada(null);
      else aoVoltar();
    };
    document.addEventListener('keydown', aoTeclar);
    return () => document.removeEventListener('keydown', aoTeclar);
  }, [aoVoltar, celular, confirmarApagar, selecionada]);

  const criar = async () => {
    const erro = validarNovaTag(nomeNovo, itens.map((item) => item.nome));
    if (erro) return setErroNovo(MENSAGEM_ERRO_NOME_TAG[erro]);
    const salva = await acoesCadastroTags.salvar(nomeNovo, null);
    setCriando(false);
    setNomeNovo('');
    setErroNovo(null);
    setSelecionada(salva.chave);
  };

  const renomear = async (de: ItemTagPagina, para: string) => {
    setFusao(null);
    await aoRenomear(de.nome, para);
    await acoesCadastroTags.renomear(de.nome, para);
    if (tagAtiva && chaveTag(tagAtiva) === de.chave) aoEscolherTag(para);
    setSelecionada(chaveTag(para));
  };

  const salvarNome = () => {
    if (!atual) return;
    const para = normalizarTag(nomeEdicao);
    if (!para || para === atual.nome) return setNomeEdicao(atual.nome);
    const destino = itens.find((item) => item.chave === chaveTag(para) && item.chave !== atual.chave);
    if (destino) return setFusao(destino.nome);
    void renomear(atual, para);
  };

  const apagar = async (item: ItemTagPagina) => {
    setConfirmarApagar(null);
    if (item.total > 0) await aoApagar(item.nome);
    await acoesCadastroTags.apagar(item.nome);
    if (tagAtiva && chaveTag(tagAtiva) === item.chave) aoEscolherTag(null);
    if (selecionada === item.chave) setSelecionada(null);
  };

  const editarNome = (item: ItemTagPagina) => {
    setSelecionada(item.chave);
    window.setTimeout(() => campoNome.current?.focus(), 0);
  };

  const linha = (item: ItemTagPagina) => {
    const ativa = atual?.chave === item.chave;
    if (confirmarApagar === item.chave) {
      return (
        <li key={item.chave} className="flex min-h-12 flex-wrap items-center gap-2 rounded-lg bg-danger-soft px-2 py-2">
          <span className="min-w-0 flex-1 text-[13px] text-ink">
            {item.total > 0 ? `Tirar #${item.nome} de ${totalTexto(item.total)}? Os laços continuam no mural.` : `Apagar #${item.nome}?`}
          </span>
          <Botao variante="fantasma" onClick={() => setConfirmarApagar(null)}>Cancelar</Botao>
          <Botao variante="perigo" onClick={() => void apagar(item)}>Apagar</Botao>
        </li>
      );
    }
    return (
      <li
        key={item.chave}
        className={`group flex min-h-12 items-center gap-1 rounded-lg pe-1 ${ativa ? 'bg-subtle text-ink' : 'text-ink hover:bg-hover'}`}
      >
        <button
          type="button"
          aria-current={ativa ? 'true' : undefined}
          onClick={() => setSelecionada(item.chave)}
          className="flex min-h-12 min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-lg px-2 text-left focus-visible:outline-2 focus-visible:outline-brand"
        >
          <Ladrilho item={item} />
          <span className="min-w-0 flex-1 truncate text-[14px] font-medium">#{item.nome}</span>
          <span className={`shrink-0 text-[12px] ${ativa ? '' : 'text-ink-muted'}`}>{totalTexto(item.total)}</span>
        </button>
        <span className={`flex shrink-0 gap-0.5 ${ativa || celular ? '' : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100'}`}>
          <Botao variante="fantasma" apenasIcone aria-label={`Renomear #${item.nome}`} onClick={() => editarNome(item)}>
            <Pencil className="h-4 w-4" />
          </Botao>
          <Botao variante="fantasma" apenasIcone aria-label={`Apagar #${item.nome}`} onClick={() => setConfirmarApagar(item.chave)}>
            <Trash2 className="h-4 w-4" />
          </Botao>
        </span>
      </li>
    );
  };

  const campoNovaTag = criando && (
    <div className="mb-2 px-1">
      <div className="flex items-center gap-1.5">
      <CampoTexto
        className="flex-1"
        autoFocus
        aria-label="Nome da nova tag"
        placeholder="nome da tag"
        value={nomeNovo}
        iconeEsquerda={<span className="text-ink-muted">#</span>}
        aria-invalid={erroNovo ? true : undefined}
        onChange={(ev) => {
          setNomeNovo(ev.target.value);
          setErroNovo(null);
        }}
        onKeyDown={(ev) => {
          if (ev.key === 'Enter') void criar();
          if (ev.key === 'Escape') {
            ev.preventDefault();
            setCriando(false);
            setErroNovo(null);
          }
        }}
      />
      <Botao variante="primario" onClick={() => void criar()}>Criar</Botao>
      <Botao variante="fantasma" onClick={() => { setCriando(false); setErroNovo(null); }}>Cancelar</Botao>
      </div>
      {erroNovo && <p role="alert" className="mt-1 px-1 text-[12px] text-danger">{erroNovo}</p>}
    </div>
  );

  const lista = (
    <section aria-label="Lista de tags" className="flex w-full flex-col rounded-xl border border-border-subtle bg-panel p-2">
      {campoNovaTag}
      {itens.length === 0 && !criando ? (
        <div className="flex flex-col items-center gap-3 px-4 py-10 text-center">
          <p className="text-[14px] text-ink-secondary">Nenhuma tag ainda.</p>
          <Botao variante="primario" onClick={() => setCriando(true)}>
            <Plus className="h-4 w-4" /> Criar tag
          </Botao>
        </div>
      ) : (
        <ul className="flex flex-col gap-0.5">{visiveis.map(linha)}</ul>
      )}
      {itens.length > 0 && (
        <p className="mt-2 border-t border-border-subtle px-2 pt-2 text-[12px] text-ink-muted">
          Da mais usada para a menos usada. Também nasce tag ao escrever #nome num laço.
        </p>
      )}
    </section>
  );

  const grupos = buscarIconesTag(buscaIcone);
  const nomeFita = atual ? CORES_FITA.find((cor) => cor.id === corDaTag(atual.nome))?.rotulo : undefined;

  const editor = atual && (
    <section aria-label={`Editar #${atual.nome}`} className="flex min-w-0 flex-1 flex-col gap-5 rounded-xl border border-border-subtle bg-panel p-4">
      <div className="flex flex-col gap-1.5">
        <label htmlFor="nome-tag" className="text-[13px] font-medium text-ink">Nome</label>
        <CampoTexto
          id="nome-tag"
          ref={campoNome}
          value={nomeEdicao}
          iconeEsquerda={<span className="text-ink-muted">#</span>}
          onChange={(ev) => {
            setNomeEdicao(ev.target.value);
            setFusao(null);
          }}
          onBlur={salvarNome}
          onKeyDown={(ev) => {
            if (ev.key === 'Enter') salvarNome();
            if (ev.key === 'Escape') {
              ev.preventDefault();
              setNomeEdicao(atual.nome);
            }
          }}
        />
        {fusao && (
          <div role="alert" className="flex flex-wrap items-center gap-2 rounded-lg bg-warning-bg px-3 py-2 text-[13px] text-warning-ink">
            <span className="min-w-0 flex-1">Já existe #{fusao}. As duas viram uma só.</span>
            <Botao variante="fantasma" onClick={() => { setFusao(null); setNomeEdicao(atual.nome); }}>Cancelar</Botao>
            <Botao variante="primario" onClick={() => void renomear(atual, fusao)}>Juntar</Botao>
          </div>
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <span className="text-[13px] font-medium text-ink">Assim aparece</span>
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex h-8 items-center gap-1.5 rounded-full border px-3.5 text-[13px]" style={estiloDaTag(atual.nome)}>
            {atual.icone && MAPA_ICONES_TAG[atual.icone] && (() => { const I = MAPA_ICONES_TAG[atual.icone!]; return <I aria-hidden className="h-3.5 w-3.5" />; })()}
            #{atual.nome}
          </span>
          <span className="text-[12px] text-ink-muted">Cor {nomeFita?.toLowerCase()}, vem do nome</span>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-[13px] font-medium text-ink">Ícone</span>
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <CampoTexto
              aria-label="Buscar ícone"
              placeholder="Buscar ícone"
              value={buscaIcone}
              iconeEsquerda={<Search className="h-4 w-4" />}
              onChange={(ev) => setBuscaIcone(ev.target.value)}
            />
          </div>
          <Botao
            variante="suave"
            aria-pressed={!atual.icone}
            className={atual.icone ? '' : 'bg-nav-selecionado text-ink-nav-selecionado border-transparent'}
            onClick={() => void acoesCadastroTags.salvar(atual.nome, null)}
          >
            Sem ícone
          </Botao>
        </div>
        {grupos.length === 0 && <p className="text-[13px] text-ink-muted">Nenhum ícone com esse nome.</p>}
        {grupos.map((grupo) => (
          <div key={grupo.id} className="flex flex-col gap-1.5">
            <span className="text-[12px] text-ink-muted">{grupo.rotulo}</span>
            <div role="group" aria-label={grupo.rotulo} className="flex flex-wrap gap-1">
              {grupo.icones.map((icone) => {
                const Icone = MAPA_ICONES_TAG[icone.id];
                const escolhido = atual.icone === icone.id;
                return (
                  <button
                    key={icone.id}
                    type="button"
                    aria-pressed={escolhido}
                    aria-label={rotuloIconeTag(icone.id) ?? icone.rotulo}
                    title={icone.rotulo}
                    onClick={() => void acoesCadastroTags.salvar(atual.nome, icone.id)}
                    className={`flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg focus-visible:outline-2 focus-visible:outline-brand ${
                      escolhido ? 'bg-nav-selecionado text-brand' : 'text-ink-secondary hover:bg-hover hover:text-ink'
                    }`}
                  >
                    {Icone && <Icone aria-hidden className="h-5 w-5" />}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
        <p className="text-[12px] text-ink-muted">O ícone vale na hora, no filtro e nos cartões. O nome salva ao sair do campo.</p>
      </div>
    </section>
  );

  const voltar = celular && atual ? () => setSelecionada(null) : aoVoltar;

  return (
    <div className="flex flex-col gap-4">
      <header className="flex h-auto min-h-15 flex-wrap items-center gap-3">
        <Botao variante="fantasma" apenasIcone aria-label={celular && atual ? 'Voltar para a lista' : 'Voltar para o mural'} onClick={voltar}>
          <ArrowLeft className="h-4 w-4" />
        </Botao>
        <div className="min-w-0 flex-1">
          <h1 className="text-lg font-semibold text-ink">Tags</h1>
          <p className="text-[12px] text-ink-muted">
            {itens.length === 1 ? '1 tag' : `${itens.length} tags`} · {totalComTag === 1 ? '1 laço com tag' : `${totalComTag} laços com tag`}
          </p>
        </div>
        {!(celular && atual) && (
          <>
            {itens.length > 0 && (
              <div className={celular ? 'order-last w-full' : 'w-60'}>
                <CampoTexto
                  aria-label="Buscar tag"
                  placeholder="Buscar tag"
                  value={busca}
                  iconeEsquerda={<Search className="h-4 w-4" />}
                  onChange={(ev) => setBusca(ev.target.value)}
                />
              </div>
            )}
            <Botao variante="primario" onClick={() => { setCriando(true); setErroNovo(null); }}>
              <Plus className="h-4 w-4" /> Nova tag
            </Botao>
          </>
        )}
      </header>
      {celular ? (atual ? editor : lista) : (
        <div className="grid grid-cols-[430px_1fr] items-start gap-4">
          {lista}
          {editor}
        </div>
      )}
    </div>
  );
}
