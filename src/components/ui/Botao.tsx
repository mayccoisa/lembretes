import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react';

export type VarianteBotao =
  | 'primario'
  | 'contraste'
  | 'suave'
  | 'fantasma'
  | 'perigo'
  | 'perigoSobreAlerta'
  | 'fita'
  | 'fitaPerigo';

interface BaseBotao extends ButtonHTMLAttributes<HTMLButtonElement> {
  variante?: VarianteBotao;
  /** React 19 repassa o ref como prop: serve para devolver o foco ao gatilho (UX-45). */
  ref?: Ref<HTMLButtonElement>;
  /** amplo: no celular vira botão de 48px a toda largura, texto 16px (ação principal da tela). */
  tamanho?: 'padrao' | 'amplo';
  children: ReactNode;
}

/** Botão só de ícone exige nome acessível no tipo: sem texto visível, o leitor de tela depende dele. */
type BotaoProps =
  | (BaseBotao & { apenasIcone?: false })
  | (BaseBotao & { apenasIcone: true; 'aria-label': string });

const ESTILOS_VARIANTE: Record<VarianteBotao, string> = {
  primario:
    'bg-brand text-ink-on-accent hover:bg-brand-hover border border-transparent font-semibold shadow-xs',
  contraste:
    'bg-ink text-panel hover:bg-ink-secondary border border-transparent font-semibold',
  suave:
    'bg-subtle text-ink hover:bg-hover border border-border-subtle font-medium',
  fantasma:
    'bg-transparent text-ink-secondary hover:bg-hover hover:text-ink border border-transparent font-medium',
  perigo:
    'bg-danger-soft text-danger hover:opacity-90 border border-transparent font-medium',
  /* Dentro de uma faixa bg-danger-soft: o fundo do painel devolve o contraste do texto
     (medido em 08/12/2026: escuro 6,18:1 e claro 5,46:1; perigo sobre a faixa dava 3,79:1 no escuro). */
  perigoSobreAlerta:
    'bg-panel text-danger hover:opacity-90 border border-transparent font-medium',
  /* Sobre o cartão colorido: vidro claro e texto na tinta da fita (--tinta-fita, definida no cartão). */
  fita:
    'bg-selo-fita text-(--tinta-fita) hover:bg-selo-fita-hover border border-transparent font-medium',
  /* Excluir sobre o cartão colorido: tinta da fita em repouso, vermelho só no hover. */
  fitaPerigo:
    'bg-transparent text-(--tinta-fita) hover:bg-danger-soft hover:text-danger border border-transparent font-medium',
};

/**
 * Primitivo unico de botao do Lembretes.
 * Altura travada em 32px (h-8) conforme regra T-05 do Livro Tecnico; abaixo de 640px
 * (variante celular) sobe para 44px com texto de 14px, excecao aprovada para toque.
 */
export function Botao({
  variante = 'suave',
  apenasIcone = false,
  tamanho = 'padrao',
  className = '',
  type = 'button',
  children,
  ...resto
}: BotaoProps) {
  const larguraPadrao = apenasIcone ? 'w-8 celular:w-11 px-0 justify-center' : 'px-3 gap-1.5';
  const altura =
    tamanho === 'amplo'
      ? 'h-8 text-xs celular:h-12 celular:w-full celular:justify-center celular:text-base'
      : 'h-8 text-xs celular:h-11 celular:text-sm';
  return (
    <button
      type={type}
      className={`inline-flex ${altura} shrink-0 items-center rounded-lg transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-brand ${larguraPadrao} ${ESTILOS_VARIANTE[variante]} ${className}`}
      {...resto}
    >
      {children}
    </button>
  );
}
