import { useEffect, useRef, useState } from 'react';
import { CircleCheck, CloudAlert, CloudOff, LoaderCircle, LogIn } from 'lucide-react';
import { resumirSincronizacao, type ResumoSincronizacao } from '../../contracts/statusSincronizacao';
import type { useConta } from '../../hooks/useConta';
import { useEstadoFonteWeb } from '../../hooks/useEstadoFonteWeb';
import { useSincronizacao } from '../../hooks/useSincronizacao';
import { Botao } from '../ui/Botao';
import { PainelConta } from './PainelConta';

interface Props {
  dadosConta: ReturnType<typeof useConta>;
  sincronizacaoDisponivel: boolean;
  aoEntrar: (gatilho: HTMLButtonElement) => void;
}

/**
 * Linha única da conta no pé da lateral (e no fim do menu do celular): iniciais, e-mail encurtado
 * e, à direita, o ícone do estado da sincronização. A frase do estado vai na dica e no texto de
 * leitor de tela; o clique abre o painel da conta, onde mora a ação de tentar de novo.
 */
export default function ContaNoMural({ dadosConta, sincronizacaoDisponivel, aoEntrar }: Props) {
  const [aberto, setAberto] = useState(false);
  const gatilho = useRef<HTMLButtonElement | null>(null);
  const sincronizacao = useSincronizacao();
  const conta = dadosConta.conta;
  const iniciais = (conta?.email?.slice(0, 2) || 'LC').toLocaleUpperCase('pt-BR');
  const fase = sincronizacaoDisponivel && sincronizacao.uid === conta?.uid ? sincronizacao.fase : null;
  const agora = useAgora(fase === 'em-dia' || !sincronizacao.online);
  const resumo = fase ? resumirSincronizacao({
    fase, ultimaEmDia: sincronizacao.ultimaEmDia, online: sincronizacao.online, agora,
  }) : null;
  const estadoWeb = useEstadoFonteWeb();
  const resumoWeb = !sincronizacaoDisponivel ? resumirFalhaWeb(estadoWeb) : null;
  const resumoAtual = conta ? resumoWeb ?? resumo : null;
  const rotulo = dadosConta.iniciando ? 'Conta' : 'Entrar na conta';

  useEffect(() => {
    if (!aberto || !conta) {
      gatilho.current?.focus();
      gatilho.current = null;
    }
    if (aberto && !conta) setAberto(false);
  }, [aberto, conta]);

  function fechar() {
    setAberto(false);
  }

  return (
    <>
      <Botao
        data-gatilho-conta
        variante="fantasma"
        aria-haspopup={conta ? 'dialog' : undefined}
        aria-label={conta ? undefined : dadosConta.iniciando ? 'Abrir conta' : 'Entrar na conta'}
        title={conta ? [conta.email, resumoAtual?.detalhe].filter(Boolean).join(' · ') || 'Opções da conta' : 'Entrar na conta'}
        onClick={(evento) => {
          if (conta) {
            gatilho.current = evento.currentTarget;
            setAberto(true);
          } else aoEntrar(evento.currentTarget);
        }}
        className="w-full min-w-0 ps-1.5 pe-2 text-start text-ink"
      >
        {conta ? (
          <>
            <span aria-hidden="true" className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-brand-soft text-[10px] font-semibold text-ink">{iniciais}</span>
            <span className="sr-only">Conta conectada: </span>
            <span className="min-w-0 flex-1 truncate">{conta.email ?? 'Conta sem e-mail'}</span>
            {resumoAtual && <span className="sr-only">. {resumoAtual.detalhe}</span>}
            <span className="sr-only">. Abrir opções da conta</span>
            {resumoAtual && <IconeSincronizacao resumo={resumoAtual} />}
          </>
        ) : (
          <><LogIn aria-hidden="true" className="h-4 w-4 shrink-0" /><span className="min-w-0 flex-1 truncate">{rotulo}</span></>
        )}
      </Botao>
      {aberto && conta && (
        <PainelConta dados={dadosConta} sincronizacao={sincronizacao} fase={fase} resumo={resumo} aoFechar={fechar}
          falhaWeb={resumoWeb ? { resumo: resumoWeb, tentarDeNovo: estadoWeb.tentarDeNovo } : undefined} />
      )}
    </>
  );
}

const tons: Record<ResumoSincronizacao['tom'], string> = {
  neutro: 'text-ink-muted',
  andamento: 'text-ink-muted',
  atencao: 'text-warning-ink',
};

/** Ícone de 14px à direita da linha: conta conectada não quer dizer dados em dia. */
function IconeSincronizacao({ resumo }: { resumo: ResumoSincronizacao }) {
  const Icone = resumo.tom === 'andamento' ? LoaderCircle
    : resumo.curto === 'Sem conexão' ? CloudOff
      : resumo.tom === 'atencao' ? CloudAlert : CircleCheck;
  return (
    <span data-selo-sincronizacao={resumo.tom} data-curto={resumo.curto} aria-hidden="true"
      className={`grid h-4 w-4 shrink-0 place-items-center ${tons[resumo.tom]}`}>
      <Icone className={`h-3.5 w-3.5 ${resumo.tom === 'andamento' ? 'motion-safe:animate-spin' : ''}`} />
    </span>
  );
}

/** Na web não há fila de sincronização: o ícone só aparece quando uma escrita na conta falhou. */
function resumirFalhaWeb(estado: ReturnType<typeof useEstadoFonteWeb>): ResumoSincronizacao | null {
  if (estado.imagensComFalha.size > 0) {
    return { curto: 'Imagem não salva', detalhe: 'Não foi possível salvar a imagem. O texto do laço já está salvo.', tom: 'atencao' };
  }
  if (estado.gravacaoFalhou) {
    return { curto: 'Alteração pendente', detalhe: 'Não foi possível salvar na conta. A alteração ficou guardada neste navegador.', tom: 'atencao' };
  }
  return null;
}

/** Relógio que só anda quando há texto relativo na tela ("há 2 min"). */
function useAgora(ativo: boolean) {
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => {
    if (!ativo) return;
    setAgora(Date.now());
    const relogio = setInterval(() => setAgora(Date.now()), 30_000);
    return () => clearInterval(relogio);
  }, [ativo]);
  return agora;
}
