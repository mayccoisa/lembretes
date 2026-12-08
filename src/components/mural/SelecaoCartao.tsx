import type { Laco } from '../../contracts/laco';
import { CirculoSelecao, MarcaSelecao } from '../ui/CirculoSelecao';
import type { SelecaoMural } from './MuralOrdenavel';

const POSICAO_CIRCULO = 'absolute -left-2.5 -top-2.5 z-10 celular:-left-2 celular:-top-2';

/**
 * Camada do modo seleção sobre um cartão do mural.
 * Desligado (PC): só o círculo no hover, que liga o modo com este cartão marcado.
 * Ligado: uma capa cobre o cartão inteiro, então tocar em qualquer lugar marca ou desmarca
 * e nada do cartão reage (edição, checklist, desfazer o laço, arrastar).
 */
export default function SelecaoCartao({ laco, selecao }: { laco: Laco; selecao: SelecaoMural }) {
  const marcados = selecao.ids;
  const rotulo = `Selecionar laço ${laco.titulo || laco.texto.slice(0, 40) || 'sem título'}`;

  if (!marcados) {
    return (
      <span className={POSICAO_CIRCULO}>
        <CirculoSelecao rotulo={rotulo} aoMarcar={() => selecao.aoMudar(new Set([laco.id]))} />
      </span>
    );
  }

  const marcado = marcados.has(laco.id);
  const alternar = () => {
    const nova = new Set(marcados);
    if (marcado) nova.delete(laco.id);
    else nova.add(laco.id);
    // Desmarcar o último sai do modo, como no Google Keep.
    selecao.aoMudar(nova.size > 0 ? nova : null);
  };

  return (
    <button
      type="button"
      aria-pressed={marcado}
      aria-label={rotulo}
      onClick={(ev) => {
        ev.stopPropagation();
        alternar();
      }}
      className={`absolute inset-0 z-10 cursor-pointer rounded-2xl focus-visible:outline-2 focus-visible:outline-brand ${
        marcado ? 'outline-2 outline-offset-2 outline-brand' : ''
      }`}
    >
      <span className="absolute -left-2.5 -top-2.5 flex h-8 w-8 items-center justify-center celular:-left-2 celular:-top-2 celular:h-11 celular:w-11">
        <MarcaSelecao marcado={marcado} />
      </span>
    </button>
  );
}
