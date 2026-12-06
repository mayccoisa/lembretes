import { lazy, Suspense } from 'react';
import { Settings2 } from 'lucide-react';
import type { FiltroPasta } from '../../contracts/pastas';
import { usePastas } from '../../hooks/usePastas';
import { Seletor, type OpcaoSeletor } from '../ui/Seletor';

const PainelGerenciarPastas = lazy(() =>
  import('./PainelGerenciarPastas').then((m) => ({ default: m.PainelGerenciarPastas })),
);

const GERENCIAR = 'acao:gerenciar';

function paraValor(filtro: FiltroPasta): string {
  if (filtro.tipo === 'pasta') return `pasta:${filtro.id}`;
  return filtro.tipo;
}

function paraFiltro(valor: string): FiltroPasta {
  if (valor.startsWith('pasta:')) return { tipo: 'pasta', id: valor.slice('pasta:'.length) };
  return valor === 'sem-pasta' ? { tipo: 'sem-pasta' } : { tipo: 'todas' };
}

interface SeletorPastaMuralProps {
  contarLacos: (pastaId: string) => number;
  gerenciarAberto: boolean;
  aoMudarGerenciar: (aberto: boolean) => void;
  /** `fantasma`: gatilho do cabeçalho do celular ("Todos os laços ▾"). */
  variante?: 'suave' | 'fantasma' | 'titulo';
}

/** Filtro de pasta do mural: Todas, Sem pasta, cada pasta e a ação Gerenciar pastas. */
export function SeletorPastaMural({ contarLacos, gerenciarAberto, aoMudarGerenciar, variante = 'suave' }: SeletorPastaMuralProps) {
  const p = usePastas();

  const opcoes: OpcaoSeletor<string>[] = [
    { valor: 'todas', rotulo: 'Todas' },
    { valor: 'sem-pasta', rotulo: 'Sem pasta' },
    ...p.pastas.map((pasta) => ({ valor: `pasta:${pasta.id}`, rotulo: pasta.nome })),
    {
      valor: GERENCIAR,
      rotulo: 'Gerenciar pastas',
      acao: true,
      separadaAntes: true,
      icone: <Settings2 className="h-3.5 w-3.5" />,
    },
  ];

  return (
    <div className="relative inline-flex min-w-0">
      <Seletor
        rotulo="Pasta"
        valor={paraValor(p.filtroPasta)}
        opcoes={opcoes}
        variante={variante}
        conteudoGatilho={variante !== 'suave' ? p.rotuloFiltro : undefined}
        title="Escolher a pasta mostrada no mural"
        aoEscolher={(valor) => {
          if (valor === GERENCIAR) aoMudarGerenciar(true);
          else p.definirFiltroPasta(paraFiltro(valor));
        }}
      />
      {gerenciarAberto && (
        <Suspense fallback={null}>
          <PainelGerenciarPastas
            pastas={p.pastas}
            contarLacos={contarLacos}
            aoCriar={p.criarPasta}
            aoRenomear={p.renomearPasta}
            aoApagar={p.apagarPasta}
            aoFechar={() => aoMudarGerenciar(false)}
          />
        </Suspense>
      )}
    </div>
  );
}
