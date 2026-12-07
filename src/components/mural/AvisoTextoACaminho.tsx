import { AlertCircle, Clock } from 'lucide-react';
import { Botao } from '../ui/Botao';
import { useTextoACaminho } from '../../hooks/useTextoACaminho';

/** Linha discreta no cartão do laço amarrado enquanto o texto da voz não chega. */
export function AvisoTextoACaminho({ lacoId }: { lacoId: string }) {
  const aCaminho = useTextoACaminho(lacoId);
  if (!aCaminho) return null;
  if (!aCaminho.vinculo.erro) {
    return (
      <p className="mt-2 flex items-center gap-1.5 text-xs text-ink-secondary" role="status">
        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
        Texto a caminho
      </p>
    );
  }
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs" role="alert">
      <span className="flex items-center gap-1.5 text-ink-secondary">
        <AlertCircle className="h-3.5 w-3.5 text-danger" aria-hidden="true" />
        Não deu para transcrever. {aCaminho.vinculo.erro}
      </span>
      <Botao
        variante="fantasma"
        onClick={(ev) => {
          ev.stopPropagation();
          aCaminho.tentarDeNovo();
        }}
      >
        Tentar de novo
      </Botao>
      <Botao
        variante="fantasma"
        onClick={(ev) => {
          ev.stopPropagation();
          aCaminho.desistir();
        }}
      >
        Desistir
      </Botao>
    </div>
  );
}
