import { Undo2, X } from 'lucide-react';
import { rotuloAchado, type AchadoAplicado } from '../../contracts/achadosFala';

interface EntendiFalaProps {
  achados: AchadoAplicado[];
  aoDesfazer: (achado: AchadoAplicado) => void;
  aoDispensar: () => void;
}

/** Linha "Entendi:" logo abaixo do texto (A-10): um chip por achado da fala, cada um com desfazer. */
export function EntendiFala({ achados, aoDesfazer, aoDispensar }: EntendiFalaProps) {
  if (achados.length === 0) return null;
  return (
    <div role="group" aria-label="O que a fala preencheu" className="flex flex-wrap items-center gap-1.5 text-xs">
      <span className="font-medium text-ink-secondary">Entendi:</span>
      {achados.map((achado) => {
        const rotulo = rotuloAchado(achado);
        return (
          <span
            key={achado.id}
            className="inline-flex h-6 items-center gap-0.5 rounded-full bg-subtle pl-2 pr-0.5 text-[11px] font-medium text-ink"
          >
            <span>{rotulo}</span>
            <button
              type="button"
              onClick={() => aoDesfazer(achado)}
              aria-label={`Desfazer ${rotulo}`}
              title="Desfazer"
              className="inline-flex h-5 w-5 items-center justify-center rounded-full text-ink-muted hover:bg-hover hover:text-ink active:scale-[0.96] transition-[background-color,color,transform]"
            >
              <Undo2 className="h-3 w-3" />
            </button>
          </span>
        );
      })}
      <button
        type="button"
        onClick={aoDispensar}
        aria-label="Dispensar o que foi entendido"
        title="Dispensar"
        className="inline-flex h-6 w-6 items-center justify-center rounded-full text-ink-muted hover:bg-hover hover:text-ink active:scale-[0.96] transition-[background-color,color,transform]"
      >
        <X className="h-3 w-3" />
      </button>
    </div>
  );
}
