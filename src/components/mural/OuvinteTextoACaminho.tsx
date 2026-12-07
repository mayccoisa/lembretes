import type { AtualizarLacoInput } from '../../contracts/laco';
import { useOuvinteTextoACaminho } from '../../hooks/useOuvinteTextoACaminho';

/** Sem tela: põe o texto transcrito no laço amarrado antes de a fila terminar. Carrega sob demanda. */
export function OuvinteTextoACaminho(props: { atualizar: (input: AtualizarLacoInput) => Promise<unknown> }) {
  useOuvinteTextoACaminho(props);
  return null;
}
