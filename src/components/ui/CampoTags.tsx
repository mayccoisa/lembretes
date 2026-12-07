import { useId, useState, type KeyboardEvent } from 'react';
import { Tag, X } from 'lucide-react';
import { estiloDaTag } from '../../contracts/corTag';
import { MAXIMO_TAGS, normalizarListaTags, normalizarTag, sugerirTags, temTag } from '../../contracts/tags';

interface CampoTagsProps {
  tags: string[];
  aoMudar: (tags: string[]) => void;
  /** Tags já em uso no mural, oferecidas como sugestão. */
  existentes: string[];
  /** Nome acessível do campo (não há rótulo visível). */
  rotulo?: string;
  placeholder?: string;
  className?: string;
  /** Hashtags ainda no texto (T-2): chip tracejado, vira tag ao amarrar ou salvar. */
  previa?: string[];
}

/**
 * Campo de tags de 32px (h-8, regra T-05) no PC e 48px no celular: ícone de tag,
 * chips e input com sugestões.
 * Teclado: Enter ou vírgula adicionam, Backspace no campo vazio tira a última,
 * setas escolhem a sugestão e Esc fecha a lista.
 */
export function CampoTags({
  tags,
  aoMudar,
  existentes,
  rotulo = 'Tags',
  placeholder = 'Adicionar tag',
  className = '',
  previa = [],
}: CampoTagsProps) {
  const [texto, setTexto] = useState('');
  const [aberta, setAberta] = useState(false);
  const [destaque, setDestaque] = useState(-1);
  const idLista = useId();
  const cheio = tags.length >= MAXIMO_TAGS;
  const sugestoes = aberta && !cheio ? sugerirTags(existentes, texto, tags) : [];

  const adicionar = (bruta: string) => {
    const tag = normalizarTag(bruta);
    setTexto('');
    setDestaque(-1);
    if (!tag || cheio || temTag(tags, tag)) return;
    aoMudar(normalizarListaTags([...tags, tag]));
  };

  const remover = (tag: string) => aoMudar(tags.filter((t) => t !== tag));

  const aoTeclar = (ev: KeyboardEvent<HTMLInputElement>) => {
    if (ev.key === 'Enter' || ev.key === ',') {
      if (ev.key === ',' || texto.trim() || destaque >= 0) ev.preventDefault();
      if (destaque >= 0 && sugestoes[destaque]) adicionar(sugestoes[destaque]);
      else if (texto.trim()) adicionar(texto);
      return;
    }
    if (ev.key === 'Backspace' && texto === '' && tags.length > 0) {
      ev.preventDefault();
      remover(tags[tags.length - 1]);
      return;
    }
    if (ev.key === 'ArrowDown' && sugestoes.length > 0) {
      ev.preventDefault();
      setDestaque((atual) => (atual + 1) % sugestoes.length);
      return;
    }
    if (ev.key === 'ArrowUp' && sugestoes.length > 0) {
      ev.preventDefault();
      setDestaque((atual) => (atual <= 0 ? sugestoes.length - 1 : atual - 1));
      return;
    }
    if (ev.key === 'Escape' && aberta && sugestoes.length > 0) {
      ev.stopPropagation();
      setAberta(false);
    }
  };

  return (
    <div className={`relative ${className}`}>
      <div className="flex h-8 items-center gap-1 overflow-x-auto rounded-lg border border-border-subtle bg-panel px-1.5 text-xs text-ink focus-within:border-brand transition-colors celular:h-12 celular:gap-1.5 celular:rounded-xl celular:px-3 celular:text-base">
        <Tag aria-hidden="true" className="ml-0.5 h-3.5 w-3.5 shrink-0 text-ink-muted celular:h-4 celular:w-4" />
        {tags.map((tag) => (
          <span
            key={tag}
            style={estiloDaTag(tag)}
            className="inline-flex h-6 shrink-0 items-center gap-0.5 rounded-full border pl-2 pr-0.5 text-[11px] font-medium celular:h-8 celular:pl-3 celular:text-sm"
          >
            <span>#{tag}</span>
            <button
              type="button"
              onClick={() => remover(tag)}
              aria-label={`Tirar a tag ${tag}`}
              className="inline-flex h-5 w-5 items-center justify-center rounded-full text-current opacity-70 celular:h-7 celular:w-7 hover:bg-panel/60 hover:opacity-100 active:scale-[0.96] transition-[background-color,color,transform]"
            >
              <X className="h-3 w-3" />
            </button>
          </span>
        ))}
        {previa.filter((p) => !temTag(tags, p)).map((tag) => (
          <span
            key={`previa-${tag}`}
            title="Vira tag ao amarrar ou salvar"
            className="inline-flex h-6 shrink-0 items-center rounded-full border border-dashed border-border-strong px-2 text-[11px] font-medium text-ink-muted"
          >
            #{tag}
          </span>
        ))}
        <input
          value={texto}
          onChange={(ev) => {
            setTexto(ev.target.value.replace(/,/g, ''));
            setAberta(true);
            setDestaque(-1);
          }}
          onKeyDown={aoTeclar}
          onFocus={() => setAberta(true)}
          onBlur={() => {
            setAberta(false);
            if (texto.trim()) adicionar(texto);
          }}
          disabled={cheio && texto === ''}
          placeholder={cheio ? `Máximo de ${MAXIMO_TAGS} tags` : placeholder}
          aria-label={rotulo}
          role="combobox"
          aria-expanded={sugestoes.length > 0}
          aria-controls={idLista}
          aria-autocomplete="list"
          aria-activedescendant={destaque >= 0 ? `${idLista}-${destaque}` : undefined}
          className="h-full min-w-16 flex-1 bg-transparent px-1 text-xs text-ink placeholder:text-ink-muted focus:outline-none celular:text-base"
        />
      </div>
      <ul
        id={idLista}
        role="listbox"
        aria-label="Tags sugeridas"
        hidden={sugestoes.length === 0}
        className="absolute left-0 right-0 top-full z-30 mt-1 max-h-48 overflow-auto rounded-lg border border-border-subtle bg-panel p-1 shadow-md"
      >
        {sugestoes.map((tag, indice) => (
          <li
            key={tag}
            id={`${idLista}-${indice}`}
            role="option"
            aria-selected={indice === destaque}
            // mousedown evita o blur do input antes de escolher
            onMouseDown={(ev) => {
              ev.preventDefault();
              adicionar(tag);
            }}
            className={`flex h-8 cursor-pointer items-center rounded-md px-2 text-xs celular:h-11 celular:text-base ${
              indice === destaque ? 'bg-hover text-ink' : 'text-ink-secondary hover:bg-hover'
            }`}
          >
            #{tag}
          </li>
        ))}
      </ul>
    </div>
  );
}
