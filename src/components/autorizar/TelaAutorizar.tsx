import { useEffect, useRef, useState } from 'react';
import { useConta } from '../../hooks/useConta';
import '../../hooks/usePreferencias';
import { useAutorizacao, type PedidoAutorizacao } from '../../hooks/useAutorizacao';
import { MarcaLembretes } from '../arte/LogoLembretes';
import { FormularioConta } from '../conta/FormularioConta';
import { Botao } from '../ui/Botao';
import { Insignia } from '../ui/Insignia';

const ERROS_DA_URL: Record<string, string> = {
  cliente: 'Não reconhecemos o aplicativo que pediu acesso. Volte a ele e tente conectar de novo.',
  retorno: 'O aplicativo pediu para voltar a um endereço que o Lembretes não aceita. Nada foi compartilhado.',
};

type Estado =
  | { fase: 'carregando' }
  | { fase: 'erro'; mensagem: string; podeTentar: boolean }
  | { fase: 'pedido'; pedido: PedidoAutorizacao }
  | { fase: 'voltando'; host: string; permitiu: boolean };

/**
 * Consentimento do Conectar IA (plano MCP, seção 2.4): o aplicativo de IA manda a pessoa para cá,
 * ela entra na conta e decide. Permitir e Cancelar voltam para o aplicativo pelo redirect do pedido.
 */
export default function TelaAutorizar() {
  const busca = new URLSearchParams(window.location.search);
  const pedidoId = busca.get('pedido') ?? '';
  const erroDaUrl = busca.get('erro');
  const dados = useConta();
  const { lerPedido, decidirPedido, navegarPara } = useAutorizacao();
  const { conta, iniciando, sair } = dados;
  const [estado, setEstado] = useState<Estado>(() =>
    erroDaUrl || !pedidoId
      ? { fase: 'erro', mensagem: ERROS_DA_URL[erroDaUrl ?? ''] ?? 'Este endereço não traz um pedido de conexão. Comece pelo aplicativo de IA.', podeTentar: false }
      : { fase: 'carregando' });
  const [ocupado, setOcupado] = useState(false);
  const titulo = useRef<HTMLHeadingElement>(null);

  async function decidir(permitir: boolean, host: string) {
    setOcupado(true);
    try {
      const url = await decidirPedido(pedidoId, permitir);
      setEstado({ fase: 'voltando', host, permitiu: permitir });
      navegarPara(url);
    } catch (falha) {
      setEstado({ fase: 'erro', mensagem: (falha as Error).message, podeTentar: true });
    } finally {
      setOcupado(false);
    }
  }

  function carregar() {
    if (!pedidoId || erroDaUrl || iniciando) return;
    setEstado({ fase: 'carregando' });
    lerPedido(pedidoId).then((pedido) => {
      // P9: mesma conta, mesmo cliente e conexão ativa: não pergunta de novo.
      if (pedido.lembrado && conta) void decidir(true, pedido.hostRetorno);
      else setEstado({ fase: 'pedido', pedido });
    }, (falha: Error) => setEstado({ fase: 'erro', mensagem: falha.message, podeTentar: true }));
  }

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(carregar, [pedidoId, iniciando, conta?.uid]);
  useEffect(() => { titulo.current?.focus(); }, [estado.fase, Boolean(conta)]);

  return (
    <main className="min-h-dvh bg-canvas text-ink flex items-start justify-center px-4 py-12 celular:py-8">
      <section aria-labelledby="entrada-conta-titulo" className="w-full max-w-sm space-y-6">
        <MarcaLembretes tamanho={32} />
        {estado.fase === 'carregando' && <p role="status" className="text-sm text-ink-secondary">Carregando o pedido de conexão.</p>}

        {estado.fase === 'erro' && (
          <div className="space-y-4">
            <h1 id="entrada-conta-titulo" ref={titulo} tabIndex={-1} className="text-2xl font-semibold outline-none">Não deu para conectar</h1>
            <p role="alert" className="text-sm text-ink-secondary">{estado.mensagem}</p>
            {estado.podeTentar && <Botao variante="primario" onClick={carregar}>Tentar de novo</Botao>}
          </div>
        )}

        {estado.fase === 'voltando' && (
          <p role="status" className="text-sm text-ink-secondary">
            {estado.permitiu ? 'Acesso permitido.' : 'Conexão cancelada.'} Voltando para {estado.host}.
          </p>
        )}

        {estado.fase === 'pedido' && !conta && (
          <div className="space-y-6">
            <div className="space-y-2">
              <h1 id="entrada-conta-titulo" ref={titulo} tabIndex={-1} className="text-2xl font-semibold outline-none">
                Entre para conectar {estado.pedido.cliente.nome}
              </h1>
              <p className="text-sm text-ink-secondary">Depois de entrar, você confirma o que ele poderá fazer.</p>
            </div>
            <FormularioConta dados={dados} />
            <Botao variante="fantasma" disabled={ocupado} onClick={() => void decidir(false, estado.pedido.hostRetorno)}>Cancelar e voltar</Botao>
          </div>
        )}

        {estado.fase === 'pedido' && conta && (
          <div className="space-y-6">
            <div className="flex items-center gap-3">
              {estado.pedido.cliente.icone ? (
                <img src={estado.pedido.cliente.icone} alt="" className="size-10 rounded-lg bg-subtle" referrerPolicy="no-referrer" />
              ) : (
                <span aria-hidden className="grid size-10 place-items-center rounded-lg bg-subtle text-base font-semibold text-ink-secondary">
                  {estado.pedido.cliente.nome.slice(0, 1).toUpperCase()}
                </span>
              )}
              {!estado.pedido.cliente.verificado && <Insignia tom="alerta">Não verificado</Insignia>}
            </div>
            <div className="space-y-2">
              <h1 id="entrada-conta-titulo" ref={titulo} tabIndex={-1} className="text-2xl font-semibold outline-none">
                Conectar {estado.pedido.cliente.nome} aos seus lembretes?
              </h1>
              <p className="text-sm text-ink-secondary">
                Ele poderá ver, criar, editar e concluir seus lembretes, e organizar pastas e tags.
              </p>
            </div>
            <dl className="space-y-3 rounded-lg bg-panel p-4 text-sm">
              {estado.pedido.cliente.dominio && (
                <div className="space-y-0.5">
                  <dt className="text-xs text-ink-secondary">Aplicativo publicado em</dt>
                  <dd className="break-all font-medium">{estado.pedido.cliente.dominio}</dd>
                </div>
              )}
              <div className="space-y-0.5">
                <dt className="text-xs text-ink-secondary">Conta</dt>
                <dd className="flex items-center justify-between gap-2">
                  <span className="truncate">{conta.email ?? 'Conta sem e-mail'}</span>
                  <Botao variante="fantasma" disabled={ocupado} onClick={() => void sair()}>Trocar de conta</Botao>
                </dd>
              </div>
              <div className="space-y-0.5">
                <dt className="text-xs text-ink-secondary">Volta para</dt>
                <dd className="break-all font-medium">{estado.pedido.hostRetorno}</dd>
              </div>
            </dl>
            <p className="text-xs text-ink-secondary">Você pode desconectar a qualquer momento em Conectar IA, no mural.</p>
            <div className="flex justify-end gap-2 celular:flex-col-reverse">
              <Botao variante="suave" tamanho="amplo" disabled={ocupado} onClick={() => void decidir(false, estado.pedido.hostRetorno)}>Cancelar</Botao>
              <Botao variante="primario" tamanho="amplo" disabled={ocupado} onClick={() => void decidir(true, estado.pedido.hostRetorno)}>Permitir acesso</Botao>
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
