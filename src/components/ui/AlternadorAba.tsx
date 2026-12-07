export interface OpcaoAba<T extends string> {
  id: T;
  rotulo: string;
  contador?: number;
}

interface AlternadorAbaProps<T extends string> {
  opcoes: ReadonlyArray<OpcaoAba<T>>;
  valor: T;
  aoMudar: (novo: T) => void;
  /** Nome acessível do grupo; o padrão é o filtro de estado do mural. */
  rotulo?: string;
  /** No celular, quebra em linhas em vez de rolar de lado (uso em menu estreito). */
  quebrarLinha?: boolean;
}

export function AlternadorAba<T extends string>({
  opcoes,
  valor,
  aoMudar,
  rotulo = 'Filtro de estado dos laços',
  quebrarLinha = false,
}: AlternadorAbaProps<T>) {
  return (
    <div
      role="tablist"
      aria-label={rotulo}
      className={`inline-flex h-8 items-center gap-1 rounded-lg border border-border-subtle bg-subtle p-0.5 celular:h-auto celular:max-w-full celular:gap-2 celular:rounded-none celular:border-0 celular:bg-transparent celular:p-0 ${
        quebrarLinha ? 'celular:flex-wrap' : 'celular:overflow-x-auto'
      }`}
    >
      {opcoes.map((op) => {
        const selecionado = op.id === valor;
        return (
          <button
            key={op.id}
            type="button"
            role="tab"
            aria-selected={selecionado}
            aria-label={op.contador === undefined ? op.rotulo : `${op.rotulo}, ${op.contador}`}
            onClick={() => aoMudar(op.id)}
            className={`inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors cursor-pointer celular:h-10 celular:shrink-0 celular:rounded-full celular:px-4 celular:text-sm ${
              selecionado
                ? 'bg-panel text-ink shadow-xs celular:bg-brand celular:text-ink-on-accent celular:shadow-none'
                : 'text-ink-secondary hover:text-ink celular:bg-subtle'
            }`}
          >
            <span aria-hidden="true">{op.rotulo}</span>
            {op.contador !== undefined && (
              <span aria-hidden="true"
                className={`inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-semibold celular:h-5 celular:min-w-5 celular:text-xs ${
                  selecionado ? 'bg-brand-soft text-brand-texto celular:bg-panel celular:text-ink' : 'bg-hover text-ink-muted'
                }`}
              >
                {op.contador}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
