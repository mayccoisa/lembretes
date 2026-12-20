import { lazy, Suspense } from 'react';
import { CalendarCheck, RotateCcw, Trash2 } from 'lucide-react';
import type { Laco } from '../../contracts/laco';
import type { Pasta } from '../../contracts/pastas';
import { Botao } from '../ui/Botao';

const MoverParaPasta = lazy(() => import('./MoverParaPasta'));

interface AcoesCartaoSecundariasProps {
  laco: Laco;
  /** Entrada, agendado ou desfeito: o ativo tem a própria fileira no cartão. */
  situacao: 'entrada' | 'agendado' | 'desfeito';
  /** Celular: só a ação principal fica no cartão; pasta e exclusão vão para o laço aberto pelo toque. */
  estreita: boolean;
  aoReamarrar: (id: string) => Promise<void>;
  aoTrazerParaHoje?: (id: string) => Promise<void>;
  aoMoverParaMural?: (id: string, pastaId?: string | null) => Promise<void>;
  pastasParaMover: ReadonlyArray<Pick<Pasta, 'id' | 'nome'>>;
  aoExcluir: (id: string) => Promise<void>;
}

/**
 * Ações dos cartões fora dos ativos (Entrada, recorrente agendado e Desfeitos).
 * Sob demanda: o mural abre na visão dos ativos e não precisa delas no primeiro desenho.
 */
export default function AcoesCartaoSecundarias({
  laco,
  situacao,
  estreita,
  aoReamarrar,
  aoTrazerParaHoje,
  aoMoverParaMural,
  pastasParaMover,
  aoExcluir,
}: AcoesCartaoSecundariasProps) {
  const excluir = (variante: 'perigo' | 'fitaPerigo') => (
    <Botao
      variante={variante}
      apenasIcone
      aria-label="Excluir definitivamente"
      title="Excluir definitivamente"
      onClick={() => void aoExcluir(laco.id)}
    >
      <Trash2 className="h-3.5 w-3.5" />
    </Botao>
  );

  if (situacao === 'entrada') {
    return (
      <>
        {aoMoverParaMural && (
          <Botao variante="suave" onClick={() => void aoMoverParaMural(laco.id)} title="Levar este laço para os ativos do mural">
            <span>Mover para o mural</span>
          </Botao>
        )}
        {!estreita && aoMoverParaMural && pastasParaMover.length > 0 && (
          <Suspense fallback={null}>
            <MoverParaPasta pastas={pastasParaMover} aoEscolher={(pastaId) => void aoMoverParaMural(laco.id, pastaId)} />
          </Suspense>
        )}
        {!estreita && excluir('perigo')}
      </>
    );
  }

  if (situacao === 'agendado') {
    return (
      <>
        {aoTrazerParaHoje && (
          <Botao variante="suave" onClick={() => void aoTrazerParaHoje(laco.id)} title="Mostrar novamente nos laços ativos hoje">
            <CalendarCheck className="h-3.5 w-3.5" />
            <span>Trazer p/ hoje</span>
          </Botao>
        )}
        {!estreita && excluir('perigo')}
      </>
    );
  }

  /* Desfeito não abre no toque, então a exclusão continua no cartão também no celular. */
  return (
    <>
      <Botao variante="fita" onClick={() => void aoReamarrar(laco.id)} title="Amarrar este laço novamente">
        <RotateCcw className="h-3.5 w-3.5" />
        <span>Reamarrar</span>
      </Botao>
      {excluir('fitaPerigo')}
    </>
  );
}
