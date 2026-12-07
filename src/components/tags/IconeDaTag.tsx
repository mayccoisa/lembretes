import { useIconeTag } from '../../hooks/useCadastroTags';

/** Ícone escolhido para a tag; nada enquanto o cadastro não carregou ou a tag não tem ícone. */
export function IconeDaTag({ nome, className = 'h-3.5 w-3.5' }: { nome: string; className?: string }) {
  const Icone = useIconeTag(nome);
  return Icone ? <Icone aria-hidden className={`shrink-0 ${className}`} /> : null;
}
