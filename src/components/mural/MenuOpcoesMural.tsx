import type { ReactNode } from 'react';
import { Check, FolderCog, Moon, Plug, SlidersHorizontal, Sun, Tags, Volume2, VolumeX, X } from 'lucide-react';
import { mesmaTag } from '../../contracts/tags';
import type { OpcaoAba } from '../ui/AlternadorAba';
import { MarcaDaTag } from './BotaoTag';

interface MenuOpcoesMuralProps<O extends string> {
  /** PC: itens de 32px. Celular: itens de 48px na régua de toque. */
  celular?: boolean;
  id: string;
  /** Só no celular: no PC a ordem mora no botão Ordenar da barra. */
  modoOrdem?: O;
  opcoesOrdem?: ReadonlyArray<OpcaoAba<O>>;
  aoMudarOrdem?: (modo: O) => void;
  /** Só no celular: no PC o filtro mora no botão Tag da barra. O mesmo estado da lateral. */
  tags?: string[];
  tagAtiva?: string | null;
  aoEscolherTag?: (tag: string | null) => void;
  somAtivo: boolean;
  tema: 'claro' | 'escuro';
  /** Fecha o menu e então roda a ação. */
  fechar: (acao?: () => void) => void;
  aoAlternarSom: () => void;
  /** Sem ele o item de tema some (no PC o tema mora num botão ao lado dos três pontos). */
  aoAlternarTema?: () => void;
  aoGerenciarPastas?: () => void;
  aoGerenciarTags?: () => void;
  rotuloAtalho?: string;
  aoConfigurarAtalho?: () => void;
  /** Só no PC: abre a tela Conectar IA. */
  aoConectarIa?: () => void;
  /** Item extra no fim (procurar atualização no PC, conta no celular). */
  rodape?: ReactNode;
}

/**
 * Corpo do menu de três pontos do mural, no PC e no celular. Carrega sob demanda no
 * primeiro clique: a lista de ordem e os ícones do menu ficam fora do boot.
 */
export default function MenuOpcoesMural<O extends string>(p: MenuOpcoesMuralProps<O>) {
  const item = p.celular
    ? 'flex h-12 w-full items-center gap-3 rounded-lg px-3 text-left text-base text-ink hover:bg-hover focus-visible:outline-2 focus-visible:outline-brand cursor-pointer'
    : 'flex h-8 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[13px] text-ink hover:bg-hover focus-visible:outline-2 focus-visible:outline-brand cursor-pointer';
  const icone = p.celular ? 'h-5 w-5' : 'h-4 w-4';
  return (
    <div
      id={p.id}
      role="group"
      aria-label="Opções do mural"
      className={`absolute z-50 flex flex-col gap-1 rounded-xl border border-border-subtle bg-elevated p-2 shadow-[var(--shadow-elevated)] ${p.celular ? 'right-1 top-12 max-h-[80dvh] w-72 overflow-y-auto' : 'right-0 top-10 w-64'}`}
    >
      {p.aoGerenciarPastas && (
        <button type="button" className={item} onClick={() => p.fechar(p.aoGerenciarPastas)}>
          <FolderCog aria-hidden="true" className={icone} /> Gerenciar pastas
        </button>
      )}
      {p.aoGerenciarTags && (
        <button type="button" className={item} onClick={() => p.fechar(p.aoGerenciarTags)}>
          <Tags aria-hidden="true" className={icone} /> Gerenciar tags
        </button>
      )}
      {p.opcoesOrdem && p.aoMudarOrdem && (
        <div role="radiogroup" aria-labelledby={`${p.id}-ordem`} className="flex flex-col gap-1 border-y border-border-subtle py-1">
          <p id={`${p.id}-ordem`} className="px-3 pt-1 text-xs font-medium text-ink-muted">Ordem dos laços</p>
          {p.opcoesOrdem.map((opcao) => {
            const marcada = opcao.id === p.modoOrdem;
            return (
              <button key={opcao.id} type="button" role="radio" aria-checked={marcada}
                className={`${item} ${marcada ? 'bg-brand-soft font-medium text-brand-hover' : ''}`}
                onClick={() => p.fechar(() => p.aoMudarOrdem?.(opcao.id))}>
                <span className="min-w-0 flex-1 truncate">{opcao.rotulo}</span>
                {marcada && <Check aria-hidden="true" className={icone} />}
              </button>
            );
          })}
        </div>
      )}
      {p.tags && p.tags.length > 0 && p.aoEscolherTag && (
        <div role="radiogroup" aria-labelledby={`${p.id}-tag`} className="flex flex-col gap-1 border-b border-border-subtle pb-1">
          <p id={`${p.id}-tag`} className="px-3 pt-1 text-xs font-medium text-ink-muted">Tag</p>
          {p.tags.map((tag) => {
            const marcada = p.tagAtiva != null && mesmaTag(p.tagAtiva, tag);
            return (
              <button key={tag} type="button" role="radio" aria-checked={marcada}
                className={`${item} ${marcada ? 'bg-brand-soft font-medium text-brand-hover' : ''}`}
                onClick={() => p.fechar(() => p.aoEscolherTag?.(marcada ? null : tag))}>
                <MarcaDaTag nome={tag} grande={p.celular} />
                <span className="min-w-0 flex-1 truncate">#{tag}</span>
                {marcada && <Check aria-hidden="true" className={icone} />}
              </button>
            );
          })}
          {p.tagAtiva != null && (
            <button type="button" className={item} onClick={() => p.fechar(() => p.aoEscolherTag?.(null))}>
              <X aria-hidden="true" className={icone} /> Limpar filtro de tag
            </button>
          )}
        </div>
      )}
      {p.aoConfigurarAtalho && (
        <button type="button" className={item} onClick={() => p.fechar(p.aoConfigurarAtalho)}>
          <SlidersHorizontal aria-hidden="true" className={icone} /> Atalho: {p.rotuloAtalho}
        </button>
      )}
      {p.aoConectarIa && (
        <button type="button" className={item} onClick={() => p.fechar(p.aoConectarIa)}>
          <Plug aria-hidden="true" className={icone} /> Conectar IA
        </button>
      )}
      <button type="button" className={item} onClick={() => p.fechar(p.aoAlternarSom)}>
        {p.somAtivo ? <VolumeX aria-hidden="true" className={icone} /> : <Volume2 aria-hidden="true" className={icone} />}
        {p.somAtivo ? 'Silenciar som da fita' : 'Ativar som da fita'}
      </button>
      {p.aoAlternarTema && (
        <button type="button" className={item} onClick={() => p.fechar(p.aoAlternarTema)}>
          {p.tema === 'claro' ? <Moon aria-hidden="true" className={icone} /> : <Sun aria-hidden="true" className={icone} />}
          {p.tema === 'claro' ? 'Mudar para tema escuro' : 'Mudar para tema claro'}
        </button>
      )}
      {p.rodape}
    </div>
  );
}
