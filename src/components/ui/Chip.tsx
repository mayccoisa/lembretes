import type { ButtonHTMLAttributes, ReactNode } from 'react';

interface ChipProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  selecionado?: boolean;
  children: ReactNode;
}

/**
 * Filtro em pílula de 32px para faixas roláveis (estado e tags do mural no celular).
 * Selecionado: fundo de contraste e texto claro; o estado também vai em aria-pressed.
 */
export function Chip({ selecionado = false, className = '', type = 'button', children, ...resto }: ChipProps) {
  const tom = selecionado
    ? 'bg-ink text-panel font-medium'
    : 'bg-subtle text-ink-secondary hover:bg-hover hover:text-ink';
  return (
    <button
      type={type}
      aria-pressed={selecionado}
      className={`inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-[13px] whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${tom} ${className}`}
      {...resto}
    >
      {children}
    </button>
  );
}
