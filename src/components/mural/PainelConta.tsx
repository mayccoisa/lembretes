import { useEffect, useRef, useState } from 'react';
import { CircleCheck, Cloud, CloudAlert, CloudOff, CloudUpload, LoaderCircle, LogOut, X } from 'lucide-react';
import type { ResumoSincronizacao } from '../../contracts/statusSincronizacao';
import type { useConta } from '../../hooks/useConta';
import type { useSincronizacao } from '../../hooks/useSincronizacao';
import { Botao } from '../ui/Botao';

type Sincronizacao = ReturnType<typeof useSincronizacao>;

interface PainelContaProps {
  dados: ReturnType<typeof useConta>;
  sincronizacao: Sincronizacao;
  fase: Sincronizacao['fase'] | null;
  resumo: ResumoSincronizacao | null;
  aoFechar: () => void;
  /** Web: escrita na conta que falhou, com a ação de tentar de novo. */
  falhaWeb?: { resumo: ResumoSincronizacao; tentarDeNovo: () => void };
}

const estados = {
  iniciando: { icone: LoaderCircle, rotulo: 'Verificando sincronização' },
  desligada: { icone: CloudUpload, rotulo: 'Sincronize este aparelho' },
  'outra-conta': { icone: CloudAlert, rotulo: 'Este aparelho usa outra conta' },
  sincronizando: { icone: LoaderCircle, rotulo: 'Sincronizando' },
  'em-dia': { icone: CircleCheck, rotulo: 'Sincronização em dia' },
  erro: { icone: CloudAlert, rotulo: 'A sincronização precisa de atenção' },
};

function StatusSincronizacao({ fase, resumo, sincronizacao }: {
  fase: Sincronizacao['fase'];
  resumo: ResumoSincronizacao | null;
  sincronizacao: Sincronizacao;
}) {
  const [ativando, setAtivando] = useState(false);
  const semConexao = !sincronizacao.online && fase !== 'desligada' && fase !== 'outra-conta';
  const Icone = semConexao ? CloudOff : estados[fase].icone;
  const rotulo = semConexao ? 'Sem conexão' : estados[fase].rotulo;
  const precisaAtencao = semConexao || fase === 'erro' || fase === 'outra-conta';
  const emAndamento = !semConexao && (fase === 'iniciando' || fase === 'sincronizando');
  const descricao = {
    iniciando: 'Conferindo a conexão deste aparelho.',
    desligada: 'Inclua nesta conta os lembretes e anexos que já estão neste aparelho.',
    'outra-conta': 'Entre com a conta que foi vinculada aos lembretes deste aparelho.',
    sincronizando: 'Enviando e recebendo lembretes e imagens.',
    'em-dia': 'Seus lembretes e imagens estão atualizados.',
    erro: 'Seus lembretes continuam disponíveis neste aparelho. Você pode tentar de novo.',
  }[fase];
  const texto = semConexao || fase === 'em-dia' ? resumo?.detalhe ?? descricao : descricao;

  async function ativar() {
    setAtivando(true);
    try {
      await sincronizacao.ativar();
    } finally {
      setAtivando(false);
    }
  }

  return (
    <div className="space-y-3 rounded-xl bg-subtle p-4">
      <div className="flex items-start gap-3" role="status">
        <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${precisaAtencao ? 'bg-warning-bg text-warning-ink' : 'bg-panel text-ink-secondary'}`}>
          <Icone aria-hidden="true" className={`h-4 w-4 ${emAndamento ? 'motion-safe:animate-spin' : ''}`} />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-ink">{rotulo}</p>
          <p className="mt-1 text-xs leading-relaxed text-ink-secondary">{texto}</p>
        </div>
      </div>
      {fase === 'desligada' && (
        <Botao variante="contraste" disabled={ativando} onClick={() => void ativar()}>
          {ativando ? 'Ativando…' : 'Ativar sincronização'}
        </Botao>
      )}
      {fase === 'erro' && !semConexao && <Botao onClick={sincronizacao.tentarNovamente}>Tentar novamente</Botao>}
    </div>
  );
}

export function PainelConta({ dados, sincronizacao, fase, resumo, aoFechar, falhaWeb }: PainelContaProps) {
  const janela = useRef<HTMLDialogElement>(null);
  const titulo = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const dialogo = janela.current;
    if (!dialogo) return;
    dialogo.showModal();
    titulo.current?.focus();
    return () => dialogo.close();
  }, []);

  return (
    <dialog
      ref={janela}
      aria-labelledby="conta-titulo"
      aria-describedby="conta-descricao"
      onCancel={(evento) => { evento.preventDefault(); aoFechar(); }}
      onClick={(evento) => { if (evento.target === evento.currentTarget) aoFechar(); }}
      style={{ boxShadow: 'var(--shadow-elevated)' }}
      className="m-auto max-h-dvh w-11/12 max-w-md overflow-y-auto rounded-2xl border border-border-subtle bg-panel p-0 text-ink backdrop:bg-overlay"
    >
      <div className="relative space-y-6 p-6 sm:p-8">
        <Botao variante="fantasma" apenasIcone aria-label="Fechar conta" onClick={aoFechar}
          className="absolute right-4 top-4">
          <X aria-hidden="true" className="h-4 w-4" />
        </Botao>
        <div className="space-y-4 pr-8">
          <span aria-hidden="true" className="grid h-12 w-12 place-items-center rounded-xl bg-brand-soft text-ink">
            <Cloud className="h-5 w-5" />
          </span>
          <div className="space-y-2">
            <h2 ref={titulo} tabIndex={-1} id="conta-titulo" className="text-2xl font-semibold leading-tight tracking-tight outline-none">
              Conta conectada
            </h2>
            <p id="conta-descricao" className="break-all text-sm leading-relaxed text-ink-secondary">{dados.conta?.email}</p>
          </div>
        </div>
        <div className="space-y-4">
          {fase && <StatusSincronizacao fase={fase} resumo={resumo} sincronizacao={sincronizacao} />}
          {falhaWeb && (
            <div className="space-y-3 rounded-xl bg-warning-bg p-4">
              <p role="status" className="text-sm leading-relaxed text-warning-ink">{falhaWeb.resumo.detalhe}</p>
              <Botao variante="suave" onClick={falhaWeb.tentarDeNovo}>Tentar de novo</Botao>
            </div>
          )}
          {dados.erro && <p role="alert" className="text-xs text-danger">{dados.erro}</p>}
          <Botao variante="fantasma" disabled={dados.ocupado} onClick={() => void dados.sair()}>
            <LogOut aria-hidden="true" className="h-4 w-4" />{dados.ocupado ? 'Saindo…' : 'Sair da conta'}
          </Botao>
        </div>
      </div>
    </dialog>
  );
}
