import type { CSSProperties, ReactNode } from 'react';
import { Insignia } from '../ui/Insignia';

interface MiniCartaoProps {
  cor: 'ambar' | 'salvia' | 'ceu';
  titulo: string;
  posicao: string;
  children: ReactNode;
}

function MiniCartao({ cor, titulo, posicao, children }: MiniCartaoProps) {
  const estilo: CSSProperties = {
    backgroundColor: `var(--fita-${cor}-bg)`,
    borderColor: `var(--fita-${cor}-borda)`,
  };
  return (
    <div style={estilo} className={`absolute w-44 rounded-2xl border p-3 shadow-sm ${posicao}`}>
      <p className="mb-2 text-sm font-semibold text-ink">{titulo}</p>
      {children}
    </div>
  );
}

/**
 * Vitrine decorativa da entrada: três laços de exemplo nas cores de fita.
 * Só ilustra; fica fora da árvore de acessibilidade.
 */
export function VitrineEntrada({ className = '' }: { className?: string }) {
  return (
    <div aria-hidden="true" className={`relative h-[300px] w-full overflow-hidden rounded-3xl ${className}`}>
      <MiniCartao cor="ambar" titulo="Pagar condomínio" posicao="left-[6%] top-[34px] -rotate-[4deg]">
        <Insignia tom="fita" corFita="ambar">Hoje 10:00</Insignia>
      </MiniCartao>
      <MiniCartao cor="salvia" titulo="Mercado da semana" posicao="right-[6%] top-[104px] rotate-[3deg]">
        <span className="flex flex-col gap-1 text-xs text-ink-secondary">
          <span>Leite e ovos</span>
          <span>Café em grão</span>
        </span>
      </MiniCartao>
      <MiniCartao cor="ceu" titulo="Ligar para a Dra. Paula" posicao="left-[9%] top-[190px] -rotate-[2deg]">
        <Insignia tom="fita" corFita="ceu">Amanhã 14:30</Insignia>
      </MiniCartao>
    </div>
  );
}
