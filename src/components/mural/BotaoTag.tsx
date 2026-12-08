import { Hash, Tag, X } from 'lucide-react';
import { estiloDaTag } from '../../contracts/corTag';
import { mesmaTag } from '../../contracts/tags';
import { useIconeTag } from '../../hooks/useCadastroTags';
import { IconeDaTag } from '../tags/IconeDaTag';
import { Botao } from '../ui/Botao';
import { Seletor } from '../ui/Seletor';

export interface BotaoTagProps {
  /** Tags em uso; sem nenhuma, quem chama não desenha o botão. */
  tags: string[];
  /** O mesmo filtro da lateral: uma tag por vez. */
  tagAtiva: string | null;
  aoEscolherTag: (tag: string | null) => void;
}

/** Ícone da tag sobre a cor fixa dela, igual à página de tags (cadastro sem ícone mostra "#"). */
export function MarcaDaTag({ nome, grande = false }: { nome: string; grande?: boolean }) {
  const caixa = grande ? 'h-7 w-7' : 'h-5 w-5';
  const icone = grande ? 'h-4 w-4' : 'h-3 w-3';
  const Icone = useIconeTag(nome) ?? Hash;
  return (
    <span aria-hidden="true" className={`flex shrink-0 items-center justify-center rounded-md border ${caixa}`} style={estiloDaTag(nome)}>
      <Icone className={icone} />
    </span>
  );
}

/**
 * Botão Tag da barra do PC, ao lado do Ordenar: abre a lista das tags em uso com ícone e cor.
 * Escolher uma aplica o filtro da lateral; com tag ativa, o gatilho mostra a tag e um X limpa.
 * Carrega depois do primeiro desenho da barra (fora do boot).
 */
export default function BotaoTag({ tags, tagAtiva, aoEscolherTag }: BotaoTagProps) {
  const ativa = tagAtiva !== null ? (tags.find((tag) => mesmaTag(tag, tagAtiva)) ?? tagAtiva) : null;
  return (
    <div className="inline-flex shrink-0 items-center gap-1">
      <Seletor
        rotulo="Filtrar por tag"
        valor={ativa}
        opcoes={tags.map((tag) => ({ valor: tag, rotulo: `#${tag}`, icone: <MarcaDaTag nome={tag} /> }))}
        aoEscolher={(tag) => aoEscolherTag(ativa !== null && mesmaTag(ativa, tag) ? null : tag)}
        title="Filtrar os laços por tag"
        conteudoGatilho={
          ativa !== null ? (
            <span className="inline-flex min-w-0 items-center gap-1.5">
              <IconeDaTag nome={ativa} />
              <span className="max-w-40 truncate">#{ativa}</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5">
              <Tag aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
              Tag
            </span>
          )
        }
      />
      {ativa !== null && (
        <Botao variante="fantasma" apenasIcone aria-label={`Limpar filtro da tag ${ativa}`} title="Limpar filtro de tag" onClick={() => aoEscolherTag(null)}>
          <X className="h-3.5 w-3.5" />
        </Botao>
      )}
    </div>
  );
}
