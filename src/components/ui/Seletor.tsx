/**
 * Seletor: botão gatilho que abre uma lista de opções (padrão listbox de seleção única).
 *
 * Quando usar: escolher UM valor entre poucos (até umas 20 opções), sem digitar. Para
 * alternar entre 2 a 4 estados sempre visíveis, use o AlternadorAba.
 *
 * Anatomia: gatilho (rótulo da opção escolhida + chevron) e lista flutuante com as opções;
 * a opção escolhida aparece com fundo e texto de destaque e um ícone de marcação.
 *
 * Régua: gatilho de 32px (h-8) no PC; abaixo de 640px a variante `celular:` sobe gatilho
 * e opções para 44px (alvo de toque). A exceção vive aqui, nunca na tela.
 *
 * Teclado: Enter, Espaço ou seta para baixo abrem e focam a opção escolhida; setas, Home e
 * End navegam; Enter ou Espaço escolhem; Esc fecha e devolve o foco ao gatilho; Tab fecha.
 * Clique fora fecha sem escolher.
 *
 * Variantes do gatilho: `suave` (padrão, igual ao Botao suave), `fantasma` (sem fundo) e
 * `titulo` (texto de cabeçalho, sem borda, para o título do mural no celular).
 */
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Check, ChevronDown } from 'lucide-react';

export interface OpcaoSeletor<V extends string> {
  valor: V;
  rotulo: string;
  /** Desenha um divisor antes da opção (ex.: ação "Gerenciar pastas" no fim da lista). */
  separadaAntes?: boolean;
  /** Opção de ação: não fica marcada como escolhida. */
  acao?: boolean;
  icone?: ReactNode;
}

interface SeletorProps<V extends string> {
  /** Nome acessível da lista e do gatilho (ex.: "Pasta"). */
  rotulo: string;
  valor: V | null;
  opcoes: ReadonlyArray<OpcaoSeletor<V>>;
  aoEscolher: (valor: V) => void;
  /** Conteúdo do gatilho; por padrão, o rótulo da opção escolhida. */
  conteudoGatilho?: ReactNode;
  variante?: 'suave' | 'fantasma' | 'titulo';
  /** Lado em que a lista se alinha ao gatilho. */
  alinhar?: 'inicio' | 'fim';
  /** Gatilho ocupa toda a largura do contêiner (campo de formulário). */
  larguraTotal?: boolean;
  /** Abre a lista para cima (gatilho perto da borda de baixo). */
  abrirParaCima?: boolean;
  title?: string;
  className?: string;
}

const ESTILO_GATILHO = {
  suave: 'h-8 px-3 text-xs bg-subtle text-ink hover:bg-hover border border-border-subtle font-medium celular:h-11 celular:text-sm',
  fantasma: 'h-8 px-2 text-xs bg-transparent text-ink-secondary hover:bg-hover hover:text-ink font-medium celular:h-11 celular:text-sm',
  titulo: 'h-8 px-1 text-sm bg-transparent text-ink hover:bg-hover font-semibold celular:h-11 celular:text-lg',
} as const;

export function Seletor<V extends string>({
  rotulo,
  valor,
  opcoes,
  aoEscolher,
  conteudoGatilho,
  variante = 'suave',
  alinhar = 'inicio',
  larguraTotal = false,
  abrirParaCima = false,
  title,
  className = '',
}: SeletorProps<V>) {
  const [aberto, setAberto] = useState(false);
  const [ativo, setAtivo] = useState(0);
  const raizRef = useRef<HTMLDivElement>(null);
  const gatilhoRef = useRef<HTMLButtonElement>(null);
  const itensRef = useRef<Array<HTMLLIElement | null>>([]);
  const idLista = useId();

  const indiceEscolhido = Math.max(
    0,
    opcoes.findIndex((o) => !o.acao && o.valor === valor),
  );
  const escolhida = opcoes.find((o) => !o.acao && o.valor === valor);

  const abrir = (indice = indiceEscolhido) => {
    setAtivo(indice);
    setAberto(true);
  };

  const fechar = (devolverFoco: boolean) => {
    setAberto(false);
    if (devolverFoco) gatilhoRef.current?.focus();
  };

  const escolher = (indice: number) => {
    const opcao = opcoes[indice];
    if (!opcao) return;
    fechar(true);
    aoEscolher(opcao.valor);
  };

  useEffect(() => {
    if (aberto) itensRef.current[ativo]?.focus();
  }, [aberto, ativo]);

  useEffect(() => {
    if (!aberto) return;
    const aoClicarFora = (ev: PointerEvent) => {
      if (!raizRef.current?.contains(ev.target as Node)) setAberto(false);
    };
    document.addEventListener('pointerdown', aoClicarFora);
    return () => document.removeEventListener('pointerdown', aoClicarFora);
  }, [aberto]);

  const teclaGatilho = (ev: KeyboardEvent<HTMLButtonElement>) => {
    if (ev.key === 'ArrowDown' || ev.key === 'Enter' || ev.key === ' ') {
      ev.preventDefault();
      abrir();
    } else if (ev.key === 'ArrowUp') {
      ev.preventDefault();
      abrir(opcoes.length - 1);
    }
  };

  const teclaLista = (ev: KeyboardEvent<HTMLUListElement>) => {
    const ultimo = opcoes.length - 1;
    if (ev.key === 'ArrowDown') setAtivo((i) => (i >= ultimo ? 0 : i + 1));
    else if (ev.key === 'ArrowUp') setAtivo((i) => (i <= 0 ? ultimo : i - 1));
    else if (ev.key === 'Home') setAtivo(0);
    else if (ev.key === 'End') setAtivo(ultimo);
    else if (ev.key === 'Enter' || ev.key === ' ') escolher(ativo);
    else if (ev.key === 'Escape') {
      ev.stopPropagation();
      fechar(true);
    } else if (ev.key === 'Tab') {
      fechar(false);
      return;
    } else return;
    ev.preventDefault();
  };

  return (
    <div ref={raizRef} className={`relative ${larguraTotal ? 'flex w-full' : 'inline-flex'} ${className}`}>
      <button
        ref={gatilhoRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={aberto}
        aria-controls={aberto ? idLista : undefined}
        aria-label={escolhida ? `${rotulo}: ${escolhida.rotulo}` : rotulo}
        title={title}
        onClick={() => (aberto ? fechar(false) : abrir())}
        onKeyDown={teclaGatilho}
        className={`inline-flex min-w-0 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg transition-colors focus-visible:outline-2 focus-visible:outline-brand ${
          larguraTotal ? 'w-full justify-between' : ''
        } ${ESTILO_GATILHO[variante]}`}
      >
        <span className="min-w-0 truncate">{conteudoGatilho ?? escolhida?.rotulo ?? rotulo}</span>
        <ChevronDown aria-hidden className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
      </button>

      {aberto && (
        <ul
          id={idLista}
          role="listbox"
          aria-label={rotulo}
          onKeyDown={teclaLista}
          className={`absolute z-40 flex max-h-80 min-w-52 flex-col overflow-auto rounded-xl border border-border-subtle bg-panel p-1 shadow-md celular:min-w-64 ${
            abrirParaCima ? 'bottom-full mb-1' : 'top-full mt-1'
          } ${alinhar === 'fim' ? 'right-0' : 'left-0'} ${larguraTotal ? 'w-full' : ''}`}
        >
          {opcoes.map((opcao, indice) => {
            const marcada = !opcao.acao && opcao.valor === valor;
            return (
              <li
                key={opcao.valor}
                ref={(el) => {
                  itensRef.current[indice] = el;
                }}
                role="option"
                aria-selected={marcada}
                tabIndex={indice === ativo ? 0 : -1}
                onClick={() => escolher(indice)}
                onMouseMove={() => indice !== ativo && setAtivo(indice)}
                className={`flex h-8 shrink-0 cursor-pointer items-center gap-2 rounded-lg px-2.5 text-xs outline-none celular:h-11 celular:text-sm ${
                  opcao.separadaAntes ? 'mt-1 border-t border-border-subtle pt-0' : ''
                } ${marcada ? 'bg-brand-soft text-brand-texto font-medium' : 'text-ink'} ${
                  indice === ativo && !marcada ? 'bg-hover' : ''
                } focus-visible:outline-2 focus-visible:outline-brand`}
              >
                {opcao.icone && <span className="shrink-0 text-ink-muted">{opcao.icone}</span>}
                <span className="min-w-0 flex-1 truncate">{opcao.rotulo}</span>
                {marcada && <Check aria-hidden className="h-3.5 w-3.5 shrink-0" />}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
