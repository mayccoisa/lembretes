import { Pencil, Pin } from 'lucide-react';
import type { Laco } from '../../contracts/laco';
import { Botao } from '../ui/Botao';
import { BotaoExcluirConfirmando } from './BotaoExcluirConfirmando';

interface AcoesCartaoAtivoProps {
  laco: Laco;
  aoEditar: (laco: Laco) => void;
  aoAlternarFixado: (laco: Laco) => Promise<void>;
  aoExcluir: (id: string) => Promise<void>;
}

const NO_HOVER = 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100';

/**
 * Fileira de editar, fixar e excluir do cartão ativo, só no PC (no celular elas vivem no laço aberto pelo toque).
 * Sob demanda: aparece no hover, então o mural abre sem ela e ela chega logo depois.
 */
export default function AcoesCartaoAtivo({ laco, aoEditar, aoAlternarFixado, aoExcluir }: AcoesCartaoAtivoProps) {
  const tinta = { color: `var(--fita-${laco.corFita}-no)` };
  return (
    <>
      <Botao variante="fantasma" apenasIcone aria-label="Editar laço" title="Editar laço" onClick={() => aoEditar(laco)} style={tinta} className={NO_HOVER}>
        <Pencil className="h-3.5 w-3.5" />
      </Botao>
      <Botao
        variante="fantasma"
        aria-pressed={laco.fixado}
        apenasIcone
        aria-label={laco.fixado ? 'Desafixar' : 'Fixar no topo'}
        title={laco.fixado ? 'Fixado no topo' : 'Fixar no topo'}
        onClick={() => void aoAlternarFixado(laco)}
        style={tinta}
        className={laco.fixado ? undefined : NO_HOVER}
      >
        <Pin aria-hidden="true" className="h-3.5 w-3.5" fill={laco.fixado ? 'currentColor' : 'none'} />
      </Botao>
      <BotaoExcluirConfirmando aoExcluir={() => aoExcluir(laco.id)} style={tinta} className={NO_HOVER} />
    </>
  );
}
