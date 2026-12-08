import { Sparkles } from 'lucide-react';
import { useConexoesIa } from '../../hooks/useConexoesIa';

interface CartaoConecteIaProps {
  /** Conta logada; sem conta o cartão aparece e o Conectar IA pede para entrar. */
  uid?: string | null;
  /** No app do PC abre o Conectar IA. */
  aoAbrir?: () => void;
  /** No /app do navegador leva ao tutorial no site. */
  href?: string;
}

const FOCO = 'focus-visible:outline-2 focus-visible:outline-brand';

/**
 * Convite para ligar a IA, no pé da lateral, logo acima da conta.
 * Com pelo menos uma conexão ativa vira a linha discreta "IA conectada" (altura de item, 32px).
 */
export function CartaoConecteIa({ uid, aoAbrir, href }: CartaoConecteIaProps) {
  const { conectada } = useConexoesIa(uid);
  const icone = <Sparkles aria-hidden="true" className="h-4 w-4 shrink-0" />;

  if (conectada) {
    const linha = `flex h-8 w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 text-left text-[13px] text-ink-secondary transition-colors hover:bg-hover hover:text-ink ${FOCO}`;
    const conteudo = <>{icone}<span className="min-w-0 flex-1 truncate">IA conectada</span></>;
    return href
      ? <a href={href} className={linha}>{conteudo}</a>
      : <button type="button" onClick={aoAbrir} className={linha}>{conteudo}</button>;
  }

  const cartao = `flex w-full cursor-pointer items-start gap-2.5 rounded-lg bg-subtle px-2.5 py-2 text-left transition-colors hover:bg-hover ${FOCO}`;
  const conteudo = (
    <>
      <span className="mt-0.5 text-brand-texto">{icone}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] font-medium text-ink">Conecte sua IA</span>
        <span className="block text-[11px] leading-snug text-ink-secondary">Crie e consulte laços pelo Claude ou ChatGPT</span>
      </span>
    </>
  );
  return href
    ? <a href={href} className={cartao}>{conteudo}</a>
    : <button type="button" onClick={aoAbrir} className={cartao}>{conteudo}</button>;
}
