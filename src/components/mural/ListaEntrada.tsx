import type { ReactNode } from 'react';
import type { Laco } from '../../contracts/laco';

interface ListaEntradaProps {
  lacos: Laco[];
  cartao: (laco: Laco) => ReactNode;
}

/** Aba Entrada: capturas do celular esperando triagem. Carregada só quando a aba abre. */
export default function ListaEntrada({ lacos, cartao }: ListaEntradaProps) {
  if (lacos.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center space-y-3">
        <h2 className="text-base font-semibold text-ink">A Entrada está vazia</h2>
        <p className="max-w-sm text-xs text-ink-muted leading-relaxed">
          No celular, toque em Compartilhar e escolha Lembretes. O que chegar aparece aqui para você levar ao mural.
        </p>
      </div>
    );
  }
  return (
    <section aria-label="Capturas do celular esperando triagem" className="space-y-3">
      <h2 className="px-1 text-xs font-semibold text-ink-muted">
        Chegaram do celular. Mova para o mural o que vale manter ({lacos.length})
      </h2>
      <div className="grid grid-cols-1 gap-4 celular:gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 items-start">
        {lacos.map(cartao)}
      </div>
    </section>
  );
}
