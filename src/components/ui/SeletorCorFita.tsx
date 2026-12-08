import { Check } from 'lucide-react';
import { CORES_FITA, type CorFita } from '../../contracts/laco';

interface SeletorCorFitaProps {
  valor: CorFita;
  aoMudar: (cor: CorFita) => void;
}

/** Amostras no tom do próprio cartão (fundo suave e contorno fino), para não gritar ao lado dos botões. */
export function SeletorCorFita({ valor, aoMudar }: SeletorCorFitaProps) {
  return (
    <div className="inline-flex h-8 items-center gap-1" role="radiogroup" aria-label="Cor da fita do laço">
      {CORES_FITA.map((cor) => {
        const ativo = cor.id === valor;
        return (
          <button
            key={cor.id}
            type="button"
            role="radio"
            aria-checked={ativo}
            aria-label={cor.rotulo}
            title={cor.rotulo}
            onClick={() => aoMudar(cor.id)}
            className="grid h-7 w-7 cursor-pointer place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-brand"
          >
            <span
              aria-hidden="true"
              style={{
                backgroundColor: `var(--fita-${cor.id}-bg)`,
                borderColor: `var(--fita-${cor.id}-no)`,
                color: `var(--fita-${cor.id}-no)`,
              }}
              className={`grid h-5 w-5 place-items-center rounded-full border transition-transform ${ativo ? 'border-2' : 'hover:scale-110'}`}
            >
              {ativo && <Check className="h-3 w-3" strokeWidth={3} />}
            </span>
          </button>
        );
      })}
    </div>
  );
}
