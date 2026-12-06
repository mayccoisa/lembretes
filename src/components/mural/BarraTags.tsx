import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Tags } from 'lucide-react';
import { mesmaTag } from '../../contracts/tags';
import { Botao } from '../ui/Botao';

const PainelGerenciarTags = lazy(() => import('./PainelGerenciarTags').then((m) => ({ default: m.PainelGerenciarTags })));

interface BarraTagsProps {
  tags: string[];
  tagAtiva: string | null;
  aoEscolher: (tag: string | null) => void;
  /** Quantos laços têm a tag, para a confirmação de apagar. */
  contarLacos: (tag: string) => number;
  aoRenomear: (de: string, para: string) => Promise<number>;
  aoApagar: (tag: string) => Promise<number>;
  /**
   * No celular os chips de tag moram no cabeçalho: aqui fica só o painel "Gerenciar tags",
   * aberto pelo menu do cabeçalho.
   */
  apenasPainel?: { aberto: boolean; aoFechar: () => void };
}

/** Barra de filtro por tag (uma ativa por vez) com o popover "Gerenciar tags". */
export function BarraTags({ tags, tagAtiva, aoEscolher, contarLacos, aoRenomear, aoApagar, apenasPainel }: BarraTagsProps) {
  const [abertoLocal, setAbertoLocal] = useState(false);
  const aberto = apenasPainel ? apenasPainel.aberto : abertoLocal;
  const setAberto = (valor: boolean) => {
    if (apenasPainel) {
      if (!valor) apenasPainel.aoFechar();
    } else setAbertoLocal(valor);
  };
  const gatilho = useRef<HTMLSpanElement>(null);
  const painel = useRef<HTMLDivElement>(null);

  const fechar = (devolverFoco = true) => {
    setAberto(false);
    if (devolverFoco) gatilho.current?.querySelector('button')?.focus();
  };

  useEffect(() => {
    if (!aberto) return;
    const aoClicarFora = (ev: MouseEvent) => {
      const alvo = ev.target as Node;
      if (painel.current?.contains(alvo) || gatilho.current?.contains(alvo)) return;
      fechar(false);
    };
    document.addEventListener('mousedown', aoClicarFora);
    return () => document.removeEventListener('mousedown', aoClicarFora);
  }, [aberto]);


  if (apenasPainel) {
    if (!aberto) return null;
    return (
      <div ref={painel} className="relative">
        <Suspense fallback={null}>
          <PainelGerenciarTags
            tags={tags}
            tagAtiva={tagAtiva}
            aoEscolher={aoEscolher}
            contarLacos={contarLacos}
            aoRenomear={aoRenomear}
            aoApagar={aoApagar}
            aoFechar={() => apenasPainel.aoFechar()}
          />
        </Suspense>
      </div>
    );
  }

  return (
    <div className="relative mb-4 flex items-center gap-2">
      <div role="group" aria-label="Filtrar por tag" className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto">
        {tags.map((tag) => {
          const ativa = tagAtiva !== null && mesmaTag(tagAtiva, tag);
          return (
            <Botao
              key={tag}
              variante={ativa ? 'contraste' : 'fantasma'}
              aria-pressed={ativa}
              onClick={() => aoEscolher(ativa ? null : tag)}
              className="shrink-0"
            >
              #{tag}
            </Botao>
          );
        })}
      </div>
      <span ref={gatilho} className="shrink-0">
      <Botao
        variante="fantasma"
        apenasIcone
        aria-label="Gerenciar tags"
        aria-haspopup="dialog"
        aria-expanded={aberto}
        onClick={() => (aberto ? fechar() : setAberto(true))}
      >
        <Tags className="h-4 w-4" />
      </Botao>
      </span>

      {aberto && (
        <div ref={painel}>
          <Suspense fallback={null}>
            <PainelGerenciarTags
              tags={tags}
              tagAtiva={tagAtiva}
              aoEscolher={aoEscolher}
              contarLacos={contarLacos}
              aoRenomear={aoRenomear}
              aoApagar={aoApagar}
              aoFechar={fechar}
            />
          </Suspense>
        </div>
      )}
    </div>
  );
}
