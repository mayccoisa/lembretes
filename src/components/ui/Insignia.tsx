import type { ReactNode } from 'react';
import { estiloDaTag } from '../../contracts/corTag';

interface InsigniaProps {
  tom?: 'neutro' | 'alerta' | 'destaque' | 'fita' | 'tag';
  /** Com tom "fita": nome da cor do cartão; o texto sai na tinta escura da fita. */
  corFita?: string;
  /** Com tom "tag": nome da tag; o selo sai na fita fixa da tag, com borda para não sumir num cartão da mesma cor. */
  tag?: string;
  children: ReactNode;
}

const ESTILO_TOM = {
  neutro: 'bg-subtle text-ink-secondary border-border-subtle',
  alerta: 'bg-warning-bg text-warning-ink border-transparent',
  destaque: 'bg-brand-soft text-brand-texto border-transparent',
  fita: 'border-transparent',
  tag: '',
};

/**
 * Selo informativo sem clique (altura 24px / h-6, distinto de controle de 32px).
 * O tom "fita" é o selo sobre o cartão colorido: vidro claro e texto na cor da fita.
 */
export function Insignia({ tom = 'neutro', corFita, tag, children }: InsigniaProps) {
  const estiloFita =
    tom === 'fita' && corFita
      ? { backgroundColor: 'var(--selo-sobre-fita)', color: `var(--fita-${corFita}-no)` }
      : tom === 'tag' && tag !== undefined
        ? estiloDaTag(tag)
        : undefined;
  return (
    <span
      style={estiloFita}
      className={`inline-flex h-6 items-center gap-1 rounded-full border px-2 text-[11px] font-medium ${ESTILO_TOM[tom]}`}
    >
      {children}
    </span>
  );
}
