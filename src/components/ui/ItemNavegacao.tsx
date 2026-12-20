import type { ButtonHTMLAttributes, ReactNode } from 'react';

interface ItemNavegacaoProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  selecionado?: boolean;
  icone?: ReactNode;
  contagem?: number;
  /** Contagem na cor da marca (ex.: "Hoje" com lembretes vencendo). */
  contagemDestaque?: boolean;
  /** Alvo aceso durante o arrasto de um laço (soltar aqui move para esta pasta). */
  alvoAceso?: boolean;
  children: ReactNode;
}

/**
 * Item de navegação da lateral do PC, 32px como todo controle (T-05).
 * Selecionado: fundo da marca claro, texto escuro da marca e peso 500, sem barra colorida ao lado.
 */
export function ItemNavegacao({
  selecionado = false,
  icone,
  contagem,
  contagemDestaque = false,
  alvoAceso = false,
  className = '',
  type = 'button',
  children,
  ...resto
}: ItemNavegacaoProps) {
  const tom = selecionado || alvoAceso
    ? 'bg-nav-selecionado text-ink-nav-selecionado font-medium'
    : 'text-ink-secondary hover:bg-hover hover:text-ink';
  return (
    <button
      type={type}
      aria-current={selecionado ? 'page' : undefined}
      className={`flex h-8 w-full min-w-0 cursor-pointer items-center gap-2.5 rounded-lg px-2.5 text-left text-[13px] celular:h-11 celular:text-sm transition-colors focus-visible:outline-2 focus-visible:outline-brand ${tom} ${className}`}
      {...resto}
    >
      {icone && <span aria-hidden="true" className="grid h-4 w-4 shrink-0 place-items-center">{icone}</span>}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {contagem !== undefined && (
        <span className={`shrink-0 text-xs tabular-nums ${contagemDestaque && contagem > 0 ? 'font-medium text-brand-texto' : 'text-ink-muted'}`}>
          {contagem}
        </span>
      )}
    </button>
  );
}
