/**
 * Logo A do Lembretes: laço branco cheio num ladrilho laranja arredondado (--logo-ladrilho).
 * Até 20px as perninhas saem (variante simplificada) para o laço continuar legível.
 */
interface LogoLembretesProps {
  tamanho?: number;
  variante?: 'ladrilho' | 'simplificada';
  /** Sem rótulo a logo é decorativa (aria-hidden). */
  rotulo?: string;
  className?: string;
}

export function LogoLembretes({ tamanho = 32, variante, rotulo, className }: LogoLembretesProps) {
  const simplificada = variante ? variante === 'simplificada' : tamanho <= 20;
  const ladrilho = 'var(--logo-ladrilho)';
  const laco = 'var(--text-on-accent)';
  return (
    <svg
      width={tamanho}
      height={tamanho}
      viewBox="0 0 64 64"
      className={className}
      role={rotulo ? 'img' : undefined}
      aria-label={rotulo}
      aria-hidden={rotulo ? undefined : true}
      focusable="false"
    >
      <rect width="64" height="64" rx="18" fill={ladrilho} />
      <path d="M30 31c-5-9-18-11-18-1s13 10 18 4z" fill={laco} />
      <path d="M34 31c5-9 18-11 18-1s-13 10-18 4z" fill={laco} />
      {!simplificada && (
        <path d="M29.5 36l-6 12M34.5 36l6 12" stroke={laco} strokeWidth="4.5" strokeLinecap="round" />
      )}
      <rect x="27.5" y="27" width="9" height="10" rx="4" fill={laco} stroke={ladrilho} strokeWidth="2.5" />
    </svg>
  );
}

interface MarcaLembretesProps {
  tamanho?: number;
  className?: string;
}

/** Logo com o wordmark "lembretes" minúsculo em Inter 600. */
export function MarcaLembretes({ tamanho = 24, className = '' }: MarcaLembretesProps) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <LogoLembretes tamanho={tamanho} />
      <span
        className="font-semibold text-[var(--text-primary)]"
        style={{ fontSize: Math.round(tamanho * 0.62), letterSpacing: '-0.03em' }}
      >
        lembretes
      </span>
    </span>
  );
}
