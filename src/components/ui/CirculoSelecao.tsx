import { Check } from 'lucide-react';

/**
 * Desenho do círculo de marcar (estilo Google Keep), 20px: só contorno quando desmarcado,
 * preenchido com a cor da marca e o Check quando marcado.
 */
export function MarcaSelecao({ marcado }: { marcado: boolean }) {
  return (
    <span
      aria-hidden
      className={`flex h-5 w-5 items-center justify-center rounded-full border-2 ${
        marcado ? 'border-brand bg-brand text-ink-on-accent' : 'border-border-strong bg-panel text-transparent'
      }`}
    >
      <Check className="h-3 w-3" strokeWidth={3} />
    </span>
  );
}

interface CirculoSelecaoProps {
  rotulo: string;
  aoMarcar: () => void;
  className?: string;
}

/**
 * Botão do círculo de marcar, para ligar o modo seleção a partir de um cartão.
 * Área de toque de 32px no PC e 44px no celular (T-05). Fica invisível até o hover
 * ou o foco do cartão (grupo `sel`).
 */
export function CirculoSelecao({ rotulo, aoMarcar, className = '' }: CirculoSelecaoProps) {
  return (
    <button
      type="button"
      aria-pressed={false}
      aria-label={rotulo}
      title={rotulo}
      onClick={(ev) => {
        ev.stopPropagation();
        aoMarcar();
      }}
      className={`inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full opacity-0 transition-opacity group-hover/sel:opacity-100 group-focus-within/sel:opacity-100 focus-visible:outline-2 focus-visible:outline-brand celular:h-11 celular:w-11 ${className}`}
    >
      <MarcaSelecao marcado={false} />
    </button>
  );
}
