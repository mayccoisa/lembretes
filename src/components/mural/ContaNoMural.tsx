import { useEffect, useRef, useState } from 'react';
import { ChevronDown, CircleCheck, CloudAlert, CloudOff, LoaderCircle, LogIn } from 'lucide-react';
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
  const resumoSincronizacao = (resumoWeb ?? resumo)?.detalhe ?? '';
  const rotulo = dadosConta.iniciando ? 'Conta' : 'Entrar';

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
      {conta && resumo && <SeloSincronizacao resumo={resumo} />}
      {conta && resumoWeb && (
        <>
          <SeloSincronizacao resumo={resumoWeb} />
          <Botao variante="fantasma" onClick={estadoWeb.tentarDeNovo}>Tentar de novo</Botao>
        </>
      )}
      <Botao
        data-gatilho-conta
        variante={conta ? 'suave' : 'fantasma'}
        aria-haspopup={conta ? 'dialog' : undefined}
        aria-label={conta ? [`Conta conectada: ${conta.email ?? 'sem e-mail'}.`, resumoSincronizacao, 'Abrir opções da conta'].filter(Boolean).join(' ')
          : dadosConta.iniciando ? 'Abrir conta' : 'Entrar na conta'}
        title={conta ? [conta.email, resumoSincronizacao].filter(Boolean).join(' · ') || 'Opções da conta' : 'Entrar na conta'}
        onClick={(evento) => {
          if (conta) {
            gatilho.current = evento.currentTarget;
            setAberto(true);
          } else aoEntrar(evento.currentTarget);
        }}
        className={conta ? 'ps-1.5' : undefined}
      >
        {conta ? (
          <>
            <span aria-hidden="true" className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-brand-soft text-xs font-semibold text-ink">{iniciais}</span>
            <span>Conectado</span>
            <ChevronDown aria-hidden="true" className="h-3.5 w-3.5 text-ink-secondary" />
          </>
        ) : (
          <><LogIn aria-hidden="true" className="h-4 w-4" /><span>{rotulo}</span></>
        )}
      </Botao>
      {aberto && conta && <PainelConta dados={dadosConta} sincronizacao={sincronizacao} fase={fase} resumo={resumo} aoFechar={fechar} />}
    </>
  );
}

const tons: Record<ResumoSincronizacao['tom'], string> = {
  neutro: 'bg-subtle text-ink-secondary',
  andamento: 'bg-subtle text-ink-secondary',
  atencao: 'bg-warning-bg text-warning-ink',
};

/** Estado da sincronização, separado do botão da conta: conta conectada não quer dizer dados em dia. */
function SeloSincronizacao({ resumo }: { resumo: ResumoSincronizacao }) {
  const Icone = resumo.tom === 'andamento' ? LoaderCircle
    : resumo.curto === 'Sem conexão' ? CloudOff
      : resumo.tom === 'atencao' ? CloudAlert : CircleCheck;
  return (
    <span data-selo-sincronizacao={resumo.tom}
      className={`hidden h-6 shrink-0 items-center gap-1.5 rounded-md px-2 text-xs font-medium sm:inline-flex ${tons[resumo.tom]}`}>
      <Icone aria-hidden="true" className={`h-3.5 w-3.5 ${resumo.tom === 'andamento' ? 'motion-safe:animate-spin' : ''}`} />
      <span>{resumo.curto}</span>
    </span>
  );
}

/** Na web não há fila de sincronização: o selo só aparece quando uma escrita na conta falhou. */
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
