import { useState } from 'react';
import { Check, Pencil, Trash2, X } from 'lucide-react';
import { mesmaTag, normalizarTag } from '../../contracts/tags';
import { Botao } from '../ui/Botao';
import { CampoTexto } from '../ui/CampoTexto';

interface PainelGerenciarTagsProps {
  tags: string[];
  tagAtiva: string | null;
  aoEscolher: (tag: string | null) => void;
  contarLacos: (tag: string) => number;
  aoRenomear: (de: string, para: string) => Promise<number>;
  aoApagar: (tag: string) => Promise<number>;
  aoFechar: () => void;
}

type Edicao = { tipo: 'renomear'; tag: string; valor: string } | { tipo: 'apagar'; tag: string } | null;

/** Popover "Gerenciar tags": renomear e apagar. Carrega sob demanda a partir da BarraTags. */
export function PainelGerenciarTags({
  tags,
  tagAtiva,
  aoEscolher,
  contarLacos,
  aoRenomear,
  aoApagar,
  aoFechar,
}: PainelGerenciarTagsProps) {
  const [edicao, setEdicao] = useState<Edicao>(null);
  const [ocupado, setOcupado] = useState(false);

  if (tags.length === 0) return null;

  const confirmarRenome = async () => {
    if (edicao?.tipo !== 'renomear') return;
    const para = normalizarTag(edicao.valor);
    if (!para || para === edicao.tag) {
      setEdicao(null);
      return;
    }
    setOcupado(true);
    try {
      await aoRenomear(edicao.tag, para);
      if (tagAtiva && mesmaTag(tagAtiva, edicao.tag)) aoEscolher(para);
      setEdicao(null);
    } finally {
      setOcupado(false);
    }
  };

  const confirmarApagar = async () => {
    if (edicao?.tipo !== 'apagar') return;
    setOcupado(true);
    try {
      await aoApagar(edicao.tag);
      if (tagAtiva && mesmaTag(tagAtiva, edicao.tag)) aoEscolher(null);
      setEdicao(null);
    } finally {
      setOcupado(false);
    }
  };

  const destinoExiste =
    edicao?.tipo === 'renomear' &&
    tags.some((t) => !mesmaTag(t, edicao.tag) && mesmaTag(t, edicao.valor));

  return (
    <div
      role="dialog"
      aria-label="Gerenciar tags"
      onKeyDown={(ev) => {
        if (ev.key !== 'Escape') return;
        ev.stopPropagation();
        if (edicao) setEdicao(null);
        else aoFechar();
      }}
      className="absolute right-0 top-full z-30 mt-2 w-72 rounded-xl border border-border-subtle bg-panel p-2 shadow-md"
    >
      <p className="px-2 pb-2 pt-1 text-xs font-medium text-ink-secondary">Gerenciar tags</p>
      <ul className="flex max-h-72 flex-col gap-1 overflow-auto">
        {tags.map((tag) => (
          <li key={tag}>
            {edicao?.tipo === 'renomear' && edicao.tag === tag ? (
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-1">
                  <CampoTexto
                    autoFocus
                    value={edicao.valor}
                    aria-label={`Novo nome da tag ${tag}`}
                    onChange={(ev) => setEdicao({ ...edicao, valor: ev.target.value })}
                    onKeyDown={(ev) => {
                      if (ev.key === 'Enter') void confirmarRenome();
                    }}
                    className="flex-1"
                  />
                  <Botao apenasIcone variante="primario" aria-label="Salvar nome" disabled={ocupado} onClick={() => void confirmarRenome()}>
                    <Check className="h-4 w-4" />
                  </Botao>
                  <Botao apenasIcone variante="fantasma" aria-label="Cancelar" onClick={() => setEdicao(null)}>
                    <X className="h-4 w-4" />
                  </Botao>
                </div>
                {destinoExiste && (
                  <p className="px-1 text-[11px] text-ink-secondary">
                    Já existe #{normalizarTag(edicao.valor)}. As duas viram uma só.
                  </p>
                )}
              </div>
            ) : edicao?.tipo === 'apagar' && edicao.tag === tag ? (
              <div className="flex flex-col gap-2 rounded-lg bg-subtle p-2">
                <p className="text-xs text-ink">
                  Tirar #{tag} de {contarLacos(tag) === 1 ? '1 laço' : `${contarLacos(tag)} laços`}? Os laços continuam no mural.
                </p>
                <div className="flex justify-end gap-1">
                  <Botao variante="fantasma" autoFocus onClick={() => setEdicao(null)}>
                    Cancelar
                  </Botao>
                  <Botao variante="perigo" disabled={ocupado} onClick={() => void confirmarApagar()}>
                    Apagar tag
                  </Botao>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-1">
                <span className="min-w-0 flex-1 truncate px-2 text-xs text-ink">#{tag}</span>
                <Botao
                  apenasIcone
                  variante="fantasma"
                  aria-label={`Renomear a tag ${tag}`}
                  onClick={() => setEdicao({ tipo: 'renomear', tag, valor: tag })}
                >
                  <Pencil className="h-3.5 w-3.5" />
                </Botao>
                <Botao
                  apenasIcone
                  variante="fantasma"
                  aria-label={`Apagar a tag ${tag}`}
                  onClick={() => setEdicao({ tipo: 'apagar', tag })}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Botao>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
