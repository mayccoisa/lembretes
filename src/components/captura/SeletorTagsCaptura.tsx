import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Plus } from 'lucide-react';
import { MAXIMO_TAGS, normalizarTag, temTag } from '../../contracts/tags';
import { Botao } from '../ui/Botao';
import { CampoTexto } from '../ui/CampoTexto';

interface SeletorTagsCapturaProps {
  /** Tags já em uso, da mais usada para a menos usada. */
  emUso: string[];
  escolhidas: string[];
  aoMudar: (tags: string[]) => void;
}

/**
 * Chips de tag por toque na captura do celular: tocar marca e desmarca, "Nova tag" cria na hora.
 * Mesmo padrão do filtro do mural (Botao com aria-pressed, contraste quando marcada).
 */
export function SeletorTagsCaptura({ emUso, escolhidas, aoMudar }: SeletorTagsCapturaProps) {
  const [criando, setCriando] = useState(false);
  const [texto, setTexto] = useState('');
  const gatilho = useRef<HTMLSpanElement>(null);
  const voltarFoco = useRef(false);
  const descartar = useRef(false);
  const cheio = escolhidas.length >= MAXIMO_TAGS;
  const novas = escolhidas.filter((tag) => !temTag(emUso, tag));
  const chips = [...emUso, ...novas];

  useEffect(() => {
    if (!criando && voltarFoco.current) {
      voltarFoco.current = false;
      gatilho.current?.querySelector('button')?.focus();
    }
  }, [criando]);

  const abrirCampo = () => {
    descartar.current = false;
    setCriando(true);
  };

  const alternar = (tag: string) => {
    if (temTag(escolhidas, tag)) aoMudar(escolhidas.filter((existente) => existente !== tag));
    else if (!cheio) aoMudar([...escolhidas, tag]);
  };

  const fecharCampo = (devolverFoco: boolean) => {
    const tag = descartar.current ? '' : normalizarTag(texto);
    if (tag && !cheio && !temTag(escolhidas, tag)) aoMudar([...escolhidas, tag]);
    setTexto('');
    voltarFoco.current = devolverFoco;
    setCriando(false);
  };

  const aoTeclar = (evento: KeyboardEvent<HTMLInputElement>) => {
    if (evento.key === 'Enter') {
      evento.preventDefault();
      fecharCampo(true);
    } else if (evento.key === 'Escape') {
      evento.preventDefault();
      descartar.current = true;
      fecharCampo(true);
    }
  };

  return (
    <div className="flex flex-col gap-1.5">
      <span id="rotulo-tags-captura" className="text-sm font-medium">
        Tags
      </span>
      <div role="group" aria-labelledby="rotulo-tags-captura" className="flex flex-wrap items-center gap-1.5 celular:-mx-4 celular:flex-nowrap celular:overflow-x-auto celular:px-4 celular:py-1">
        {chips.map((tag) => {
          const marcada = temTag(escolhidas, tag);
          return (
            <Botao
              key={tag}
              type="button"
              variante={marcada ? 'contraste' : 'suave'}
              aria-pressed={marcada}
              disabled={!marcada && cheio}
              onClick={() => alternar(tag)}
            >
              #{tag}
            </Botao>
          );
        })}
        {criando ? (
          <CampoTexto
            aria-label="Nome da nova tag"
            value={texto}
            onChange={(evento) => setTexto(evento.target.value)}
            onKeyDown={aoTeclar}
            onBlur={() => fecharCampo(false)}
            placeholder="Ex.: mercado"
            maxLength={30}
            enterKeyHint="done"
            className="w-36"
            autoFocus
          />
        ) : (
          <span ref={gatilho} className="contents">
            <Botao type="button" variante="fantasma" disabled={cheio} onClick={abrirCampo}>
              <Plus aria-hidden="true" className="mr-1 h-4 w-4" />
              Nova tag
            </Botao>
          </span>
        )}
      </div>
      {cheio && <p className="text-sm text-ink-muted">Até {MAXIMO_TAGS} tags por laço. Toque numa marcada para trocar.</p>}
    </div>
  );
}
