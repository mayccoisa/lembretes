import { useEffect, useId, useRef } from 'react';
import { Check, CheckCircle2 } from 'lucide-react';
import { Botao } from '../ui/Botao';

interface MenuMoverPastaProps {
  pastas: ReadonlyArray<{ id: string; nome: string }>;
  /** Pasta marcada como atual; ausente no mover em lote, em que nenhuma fica marcada. */
  pastaAtual?: string | null;
  aoEscolher: (pastaId: string | null) => void;
  aoFechar: () => void;
  /** Liga o modo seleção a partir do cartão segurado: linha "Selecionar vários" no topo. */
  aoSelecionarVarios?: () => void;
  titulo?: string;
}

/**
 * Folha de baixo do celular, aberta ao segurar um cartão: escolhe a pasta do laço.
 * Esc, Cancelar ou toque fora fecham sem mudar nada.
 */
export function MenuMoverPasta({
  pastas,
  pastaAtual,
  aoEscolher,
  aoFechar,
  aoSelecionarVarios,
  titulo = 'Mover para pasta',
}: MenuMoverPastaProps) {
  const idTitulo = useId();
  const lista = useRef<HTMLDivElement>(null);
  const fechar = useRef(aoFechar);
  fechar.current = aoFechar;

  // Com "Selecionar vários" à vista, já traz as peças do modo seleção: o toque seguinte num
  // cartão precisa achar a capa pronta, senão abre a edição.
  const comSelecao = Boolean(aoSelecionarVarios);
  useEffect(() => {
    if (!comSelecao) return;
    void import('./SelecaoCartao');
    void import('./BarraSelecao');
  }, [comSelecao]);

  useEffect(() => {
    (lista.current?.querySelector<HTMLButtonElement>('button') ?? lista.current?.parentElement?.querySelector<HTMLButtonElement>('button'))?.focus();
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === 'Escape') fechar.current();
    };
    window.addEventListener('keydown', aoTeclar);
    return () => window.removeEventListener('keydown', aoTeclar);
  }, []);

  // Sem pastas a folha só oferece "Selecionar vários": "Sem pasta" sozinho não move nada.
  const opcoes = pastas.length === 0 ? [] : [...pastas.map((p) => ({ id: p.id as string | null, nome: p.nome })), { id: null, nome: 'Sem pasta' }];

  return (
    <div className="fixed inset-0 z-50 flex items-end bg-overlay" onClick={aoFechar}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={idTitulo}
        className="w-full rounded-t-2xl bg-elevated px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-elevated"
        onClick={(e) => e.stopPropagation()}
      >
        {aoSelecionarVarios && (
          <div className="mb-2 border-b border-border-subtle pb-2">
            <Botao variante="fantasma" tamanho="amplo" className="w-full justify-start celular:justify-start" onClick={aoSelecionarVarios}>
              <CheckCircle2 aria-hidden className="h-4 w-4 shrink-0" />
              <span>Selecionar vários</span>
            </Botao>
          </div>
        )}
        <h2 id={idTitulo} className={pastas.length > 0 ? 'px-1 pb-2 text-base font-semibold text-ink' : 'sr-only'}>
          {titulo}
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
