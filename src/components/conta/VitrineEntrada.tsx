import type { CSSProperties, ReactNode } from 'react';
import { Insignia } from '../ui/Insignia';

type CorVitrine = 'ambar' | 'salvia' | 'ceu' | 'lavanda';

interface NotaProps {
  cor: CorVitrine;
  titulo: string;
  posicao: string;
  children: ReactNode;
}

function Nota({ cor, titulo, posicao, children }: NotaProps) {
  const estilo: CSSProperties = {
    backgroundColor: `var(--vitrine-${cor}-bg)`,
    borderColor: `var(--vitrine-${cor}-borda)`,
    boxShadow: 'var(--vitrine-sombra)',
  };
  return (
    <div style={estilo} className={`absolute w-[220px] rounded-2xl border p-4 ${posicao}`}>
      <p className="mb-2.5 text-[15px] font-semibold text-ink">{titulo}</p>
      {children}
    </div>
  );
}

/**
 * Quatro laços de exemplo soltos no painel da entrada do PC.
 * Só ilustram; ficam fora da árvore de acessibilidade.
 */
export function VitrineEntrada() {
  return (
    <div aria-hidden="true" className="relative h-[248px] w-full xl:h-[330px]">
      <div className="absolute left-0 top-0 h-[330px] w-[520px] origin-top-left scale-75 xl:scale-100">
      <Nota cor="ambar" titulo="Pagar condomínio" posicao="left-0 top-5 -rotate-[4deg]">
        <Insignia tom="fita" corFita="ambar">Hoje 10:00</Insignia>
      </Nota>
      <Nota cor="salvia" titulo="Mercado da semana" posicao="left-[240px] top-0 rotate-[3deg]">
        <span className="flex flex-col gap-1.5 text-[13px] text-ink-secondary">
          <span>Leite e ovos</span>
          <span>Café em grão</span>
          <span className="text-ink-muted line-through">Pão integral</span>
        </span>
      </Nota>
      <Nota cor="ceu" titulo="Ligar para a Dra. Paula" posicao="left-[60px] top-[160px] rotate-[2deg]">
        <Insignia tom="fita" corFita="ceu">Amanhã 14:30</Insignia>
      </Nota>
      <Nota cor="lavanda" titulo="Presente da Ana" posicao="left-[300px] top-[190px] -rotate-[3deg]">
        <span className="text-[13px] text-ink-secondary">A luminária do print.</span>
      </Nota>
      </div>
    </div>
  );
}
