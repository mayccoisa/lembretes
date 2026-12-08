/**
 * Fronteira da página /app/autorizar com o servidor de autorização (plano MCP, seção 2.4).
 * O ID token do Firebase só sai daqui para o próprio domínio, no header Authorization.
 */
import { obterIdToken } from './contaService';

export interface PedidoAutorizacao {
  /** `dominio` é o host do client_id quando o cliente veio por CIMD: é o que o documento prova. */
  cliente: { nome: string; icone: string | null; verificado: boolean; dominio: string | null };
  hostRetorno: string;
  /** P9: a conta já tem conexão ativa com este cliente, então o consentimento é lembrado. */
  lembrado: boolean;
}

async function cabecalhos(): Promise<Record<string, string>> {
  const token = await obterIdToken().catch(() => null);
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function lerErro(resposta: Response) {
  const corpo = (await resposta.json().catch(() => null)) as { error_description?: string } | null;
  return new Error(corpo?.error_description ?? 'Não foi possível falar com o servidor.');
}

export async function lerPedido(pedidoId: string): Promise<PedidoAutorizacao> {
  const resposta = await fetch(`/oauth/pedido?id=${encodeURIComponent(pedidoId)}`, { headers: await cabecalhos() });
  if (!resposta.ok) throw await lerErro(resposta);
  return resposta.json();
}

/** Permitir ou Cancelar. Devolve o endereço do aplicativo de IA para onde a página volta. */
export async function decidirPedido(pedidoId: string, permitir: boolean): Promise<string> {
  const resposta = await fetch('/oauth/aprovar', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(permitir ? await cabecalhos() : {}) },
    body: JSON.stringify({ pedido: pedidoId, permitir }),
  });
  if (!resposta.ok) throw await lerErro(resposta);
  const { redirecionar } = (await resposta.json()) as { redirecionar: string };
  return redirecionar;
}

export function navegarPara(url: string) {
  window.location.assign(url);
}
