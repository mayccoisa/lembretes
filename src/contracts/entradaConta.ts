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
}

export function resolverTelaEntradaConta(contexto: ContextoEntrada): TelaEntradaConta {
  if (contexto.capturaRapida || contexto.contaConectada || contexto.contaIndisponivel) return 'mural';
  if (contexto.origemFormulario) return contexto.restaurandoSessao ? 'aguardando' : contexto.acao;
  if (contexto.concluiuBoasVindas) return 'mural';
  return contexto.restaurandoSessao ? 'aguardando' : 'boas-vindas';
}
