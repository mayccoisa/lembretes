import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { estiloDaTag } from '../../contracts/corTag';

interface ChipProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  selecionado?: boolean;
  /** Pinta o chip com a fita fixa da tag (fundo e texto da fita). Selecionado continua em fundo de contraste. */
  tag?: string;
  children: ReactNode;
}

/**
 * Filtro em pílula de 32px para faixas roláveis (estado e tags do mural no celular).
 * Selecionado: fundo de contraste e texto claro; o estado também vai em aria-pressed.
 */
export function Chip({ selecionado = false, tag, className = '', type = 'button', style, children, ...resto }: ChipProps) {
  const tom = selecionado
    ? 'bg-ink text-panel font-medium'
    : tag !== undefined
      ? 'border hover:brightness-95'
      : 'bg-subtle text-ink-secondary hover:bg-hover hover:text-ink';
  const corTag = tag !== undefined && !selecionado ? estiloDaTag(tag) : undefined;
  return (
    <button
      type={type}
      aria-pressed={selecionado}
      className={`inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-[13px] celular:h-11 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${tom} ${className}`}
      style={corTag ? { ...corTag, ...style } : style}
      {...resto}
    >
      {children}
    </button>
  );
}
