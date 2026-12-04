import { forwardRef, type InputHTMLAttributes, type ReactNode } from 'react';

interface CampoTextoProps extends InputHTMLAttributes<HTMLInputElement> {
  iconeEsquerda?: ReactNode;
  acaoDireita?: ReactNode;
}

/**
 * Campo de entrada padrao de 32px (h-8) conforme regra T-05; abaixo de 640px sobe para 48px
 * com fonte de 16px (evita o zoom automatico do navegador do celular).
 */
export const CampoTexto = forwardRef<HTMLInputElement, CampoTextoProps>(function CampoTexto(
  { iconeEsquerda, acaoDireita, className = '', ...resto },
  ref
) {
  return (
    <div
      className={`flex h-8 celular:h-12 items-center gap-2 rounded-lg border border-border-subtle bg-panel px-2.5 text-xs text-ink focus-within:border-brand transition-colors ${className}`}
    >
      {iconeEsquerda && <span className="text-ink-muted shrink-0">{iconeEsquerda}</span>}
      <input
        ref={ref}
        className="h-full w-full bg-transparent text-xs celular:text-base text-ink placeholder:text-ink-muted focus:outline-none"
        {...resto}
      />
      {acaoDireita && <span className="shrink-0">{acaoDireita}</span>}
    </div>
  );
});
