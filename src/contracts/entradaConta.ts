export type AcaoConta = 'entrar' | 'criar' | 'redefinir';
export type OrigemFormularioConta = 'boas-vindas' | 'mural';
export type TelaEntradaConta = 'mural' | 'aguardando' | 'boas-vindas' | AcaoConta;

interface ContextoEntrada {
  contaConectada: boolean;
  restaurandoSessao: boolean;
  contaIndisponivel: boolean;
  concluiuBoasVindas: boolean;
  capturaRapida: boolean;
  origemFormulario: OrigemFormularioConta | null;
  acao: AcaoConta;
  /** Mural web: sem sessão não existe mural, nem captura rápida nem modo local. */
  contaObrigatoria?: boolean;
}

export function resolverTelaEntradaConta(contexto: ContextoEntrada): TelaEntradaConta {
  if (contexto.contaObrigatoria && !contexto.contaConectada) {
    if (contexto.restaurandoSessao) return 'aguardando';
    return contexto.origemFormulario ? contexto.acao : 'boas-vindas';
  }
  if (contexto.capturaRapida || contexto.contaConectada || contexto.contaIndisponivel) return 'mural';
  if (contexto.origemFormulario) return contexto.restaurandoSessao ? 'aguardando' : contexto.acao;
  if (contexto.concluiuBoasVindas) return 'mural';
  return contexto.restaurandoSessao ? 'aguardando' : 'boas-vindas';
}
