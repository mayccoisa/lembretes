import { useEffect, useId, useRef } from 'react';
import { Check } from 'lucide-react';
import { Botao } from '../ui/Botao';

interface MenuMoverPastaProps {
  pastas: ReadonlyArray<{ id: string; nome: string }>;
  pastaAtual: string | null;
  aoEscolher: (pastaId: string | null) => void;
  aoFechar: () => void;
}

/**
 * Folha de baixo do celular, aberta ao segurar um cartão: escolhe a pasta do laço.
 * Esc, Cancelar ou toque fora fecham sem mudar nada.
 */
export function MenuMoverPasta({ pastas, pastaAtual, aoEscolher, aoFechar }: MenuMoverPastaProps) {
  const idTitulo = useId();
  const lista = useRef<HTMLDivElement>(null);
  const fechar = useRef(aoFechar);
  fechar.current = aoFechar;

  useEffect(() => {
    lista.current?.querySelector<HTMLButtonElement>('button')?.focus();
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === 'Escape') fechar.current();
    };
    window.addEventListener('keydown', aoTeclar);
    return () => window.removeEventListener('keydown', aoTeclar);
  }, []);

  const opcoes = [...pastas.map((p) => ({ id: p.id as string | null, nome: p.nome })), { id: null, nome: 'Sem pasta' }];

  return (
    <div className="fixed inset-0 z-50 flex items-end bg-overlay" onClick={aoFechar}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={idTitulo}
        className="w-full rounded-t-2xl bg-elevated px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-elevated"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id={idTitulo} className="px-1 pb-2 text-base font-semibold text-ink">
          Mover para pasta
        </h2>
        <div ref={lista} className="flex max-h-[60vh] flex-col gap-1 overflow-y-auto">
          {opcoes.map((op) => {
            const atual = op.id === pastaAtual;
            return (
              <Botao
                key={op.id ?? 'sem-pasta'}
                variante="fantasma"
                tamanho="amplo"
                aria-current={atual ? 'true' : undefined}
                className={`justify-between ${atual ? 'bg-nav-selecionado text-ink-nav-selecionado' : ''}`}
                onClick={() => aoEscolher(op.id)}
              >
                <span className="truncate">{op.nome}</span>
                {atual && <Check aria-hidden className="h-4 w-4 shrink-0" />}
              </Botao>
            );
          })}
        </div>
        <Botao variante="suave" tamanho="amplo" className="mt-3 w-full justify-center" onClick={aoFechar}>
          Cancelar
        </Botao>
      </div>
    </div>
  );
}
