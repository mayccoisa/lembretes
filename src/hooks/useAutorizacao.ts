import { decidirPedido, lerPedido, navegarPara } from '../services/autorizacaoService';

export type { PedidoAutorizacao } from '../services/autorizacaoService';

/** Porta da página /app/autorizar para o servidor de autorização (T-01: tela não fala com serviço direto). */
export function useAutorizacao() {
  return { lerPedido, decidirPedido, navegarPara };
}
