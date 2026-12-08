import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { FolderInput, Trash2, X } from 'lucide-react';
import { Botao } from '../ui/Botao';
import { Seletor } from '../ui/Seletor';

const MenuMoverPasta = lazy(() => import('./MenuMoverPasta').then((m) => ({ default: m.MenuMoverPasta })));

/** Tempo em que o segundo toque ainda confirma, igual ao excluir de um laço. */
const JANELA_CONFIRMAR_MS = 4000;
/** Valor do Seletor para "Sem pasta": o Seletor só trabalha com texto. */
const SEM_PASTA = '__sem-pasta__';

interface BarraSelecaoProps {
  /** Aba, pasta e filtros do mural: mudar qualquer um sai do modo seleção. */
  visao: string;
  /** Ids marcados no mural. */
  selecao: ReadonlySet<string>;
  /** Cartões visíveis agora (marcado que sumiu da lista sai da seleção) e as ações em lote. */
  lacos: {
    ativosFixados: ReadonlyArray<{ id: string }>;
    ativosOutros: ReadonlyArray<{ id: string }>;
    excluirVarios: (ids: readonly string[]) => Promise<void>;
    moverVariosParaPasta: (ids: readonly string[], pastaId: string | null) => Promise<void>;
  };
  /** Celular: duas linhas no rodapé e a folha de baixo para a pasta; PC: uma linha no topo do mural. */
  celular: boolean;
  pastas: ReadonlyArray<{ id: string; nome: string }>;
  aoSair: () => void;
}

function rotuloSelecionados(n: number): string {
  return n === 1 ? '1 selecionado' : `${n} selecionados`;
}

/**
 * Barra do modo seleção: sair, contagem, mover para pasta e excluir em lote.
 * Excluir pede dois toques ("Excluir N" vira "Confirmar: excluir N?" por 4 s), sem diálogo e sem desfazer.
 */
export default function BarraSelecao({ visao, selecao, lacos, celular, pastas, aoSair }: BarraSelecaoProps) {
  const [armado, setArmado] = useState(false);
  const [folhaAberta, setFolhaAberta] = useState(false);
  const ids = [...lacos.ativosFixados, ...lacos.ativosOutros].filter((l) => selecao.has(l.id)).map((l) => l.id);
  const n = ids.length;
  const sair = useRef(aoSair);
  sair.current = aoSair;
  const folha = useRef(folhaAberta);
  folha.current = folhaAberta;

  useEffect(() => {
    if (!armado) return;
    const timer = setTimeout(() => setArmado(false), JANELA_CONFIRMAR_MS);
    return () => clearTimeout(timer);
  }, [armado]);

  // Contagem mudou: a confirmação armada valia para outro número de laços.
  useEffect(() => setArmado(false), [n]);

  // Layout: sai antes de pintar a barra na aba ou pasta nova.
  const visaoInicial = useRef(visao);
  useLayoutEffect(() => {
    if (visao !== visaoInicial.current) sair.current();
  }, [visao]);

  // Todos os marcados sumiram (busca, exclusão em outro canal): o modo se desliga.
  useEffect(() => {
    if (n === 0) sair.current();
  }, [n]);

  useEffect(() => {
    const aoTeclar = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && !ev.defaultPrevented && !folha.current) sair.current();
    };
    window.addEventListener('keydown', aoTeclar);
    return () => window.removeEventListener('keydown', aoTeclar);
  }, []);

  const mover = (pastaId: string | null) => {
    setFolhaAberta(false);
    aoSair();
    void lacos.moverVariosParaPasta(ids, pastaId);
  };

  const fechar = (
    <Botao variante="fantasma" apenasIcone aria-label="Sair da seleção" title="Sair da seleção (Esc)" onClick={aoSair}>
      <X className="h-4 w-4" />
    </Botao>
  );
  const contagem = (
    <span aria-live="polite" className="text-sm font-semibold text-ink tabular-nums">
      {rotuloSelecionados(n)}
    </span>
  );
  const botaoMover =
    pastas.length === 0 ? null : celular ? (
      <Botao variante="suave" className="flex-1 justify-center" onClick={() => setFolhaAberta(true)} disabled={n === 0}>
        <FolderInput aria-hidden className="h-4 w-4" />
        <span>Mover para pasta</span>
      </Botao>
    ) : (
      <Seletor
        rotulo="Mover para pasta"
        valor={null}
        conteudoGatilho={
          <span className="inline-flex items-center gap-1.5">
            <FolderInput aria-hidden className="h-3.5 w-3.5" />
            Mover para pasta
          </span>
        }
        opcoes={[
          ...pastas.map((p) => ({ valor: p.id, rotulo: p.nome })),
          { valor: SEM_PASTA, rotulo: 'Sem pasta', separadaAntes: true },
        ]}
        aoEscolher={(valor) => mover(valor === SEM_PASTA ? null : valor)}
      />
    );
  const botaoExcluir = (
    <Botao
      variante="perigo"
      className={celular ? 'flex-1 justify-center' : ''}
      disabled={n === 0}
      title={armado ? 'Toque de novo para excluir' : `Excluir ${n}`}
      onClick={() => {
        if (!armado) {
          setArmado(true);
          return;
        }
        setArmado(false);
        aoSair();
        void lacos.excluirVarios(ids);
      }}
      onBlur={() => setArmado(false)}
    >
      <Trash2 aria-hidden className="h-3.5 w-3.5 shrink-0" />
      <span className="whitespace-nowrap">{armado ? `Confirmar: excluir ${n}?` : `Excluir ${n}`}</span>
    </Botao>
  );

  return (
    <div
      role="toolbar"
      aria-label="Seleção de laços"
      className={
        celular
          ? 'flex flex-col gap-2'
          : 'sticky top-15 z-20 flex items-center gap-2 rounded-xl border border-border-subtle bg-elevated px-2 py-1.5'
      }
    >
      {celular ? (
        <>
          <div className="flex items-center gap-1">
            {fechar}
            {contagem}
          </div>
          <div className="flex items-center gap-2">
            {botaoMover}
            {botaoExcluir}
          </div>
        </>
      ) : (
        <>
          {fechar}
          {contagem}
          <div className="ms-auto flex items-center gap-2">
            {botaoMover}
            {botaoExcluir}
          </div>
        </>
      )}
      {folhaAberta && (
        <Suspense fallback={null}>
          <MenuMoverPasta
            pastas={pastas}
            titulo={n === 1 ? 'Mover 1 laço para pasta' : `Mover ${n} laços para pasta`}
            aoEscolher={mover}
            aoFechar={() => setFolhaAberta(false)}
          />
        </Suspense>
      )}
    </div>
  );
}
