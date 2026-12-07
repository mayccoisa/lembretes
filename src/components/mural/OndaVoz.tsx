import './painelVoz.css';

/*
 * Onda de voz separada do compositor: a janela do widget (barrinha) a usa sem puxar o painel inteiro.
 */

/** Alturas da onda, iguais a cada render: envelope em arco com variação pseudoaleatória. */
function alturasOnda(n: number, max: number, semente: number): number[] {
  let s = semente;
  return Array.from({ length: n }, (_, i) => {
    s = (s * 16807) % 2147483647;
    const envelope = 0.35 + 0.65 * Math.sin((i / n) * Math.PI);
    return Math.max(3, Math.round(max * envelope * (0.35 + (0.65 * (s % 1000)) / 1000)));
  });
}

export interface OndaProps {
  barras: number;
  altura: number;
  /** Nível da voz de 0 a 1; com a onda congelada é ignorado. */
  nivel?: number;
  congelada?: boolean;
  className?: string;
}

/**
 * Onda de barras. Gravando, as barras crescem com o nível do microfone; congelada (transcrevendo),
 * fica cinza e uma faixa da marca passa por ela. Decorativa: o estado é dito em texto ao lado.
 */
export function OndaVoz({ barras, altura, nivel = 0, congelada = false, className = '' }: OndaProps) {
  const alturas = alturasOnda(barras, altura, 7 + barras);
  const escala = congelada ? 1 : 0.45 + 0.55 * Math.min(1, Math.max(0, nivel));
  const desenhar = (cor: string) =>
    alturas.map((h, i) => (
      <i
        key={i}
        className={`voz-barra ${cor}`}
        style={{ height: h, opacity: congelada ? 1 : 0.35 + (0.65 * i) / barras }}
      />
    ));
  return (
    <span
      aria-hidden="true"
      data-onda-voz={congelada ? 'congelada' : 'viva'}
      className={`relative flex min-w-0 items-center gap-0.5 overflow-hidden ${className}`}
      style={{ height: altura }}
    >
      <span
        className="flex items-center gap-0.5 origin-center motion-safe:transition-transform motion-safe:duration-100"
        style={{ transform: `scaleY(${escala})` }}
      >
        {desenhar(congelada ? 'voz-barra-inativa' : 'bg-brand')}
      </span>
      {congelada && (
        <span className="onda-varre absolute inset-y-0 left-0 flex items-center gap-0.5">{desenhar('bg-brand')}</span>
      )}
    </span>
  );
}

/** Medidor curto do nível da voz, usado na barrinha. */
export function MedidorNivel({ nivel, barras = 18 }: { nivel: number; barras?: number }) {
  return <OndaVoz barras={barras} altura={20} nivel={nivel} className="flex-1" />;
}
