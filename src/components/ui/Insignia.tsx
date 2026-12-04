import type { ReactNode } from 'react';

interface InsigniaProps {
  tom?: 'neutro' | 'alerta' | 'destaque' | 'fita';
  /** Com tom "fita": nome da cor do cartão; o texto sai na tinta escura da fita. */
  corFita?: string;
  children: ReactNode;
}

const ESTILO_TOM = {
  neutro: 'bg-subtle text-ink-secondary border-border-subtle',
  alerta: 'bg-warning-bg text-warning-ink border-transparent',
  destaque: 'bg-brand-soft text-brand border-transparent',
  fita: 'border-transparent',
};

/**
 * Selo informativo sem clique (altura 24px / h-6, distinto de controle de 32px).
 * O tom "fita" é o selo sobre o cartão colorido: vidro claro e texto na cor da fita.
 */
export function Insignia({ tom = 'neutro', corFita, children }: InsigniaProps) {
  const estiloFita =
    tom === 'fita' && corFita
      ? { backgroundColor: 'var(--selo-sobre-fita)', color: `var(--fita-${corFita}-no)` }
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
