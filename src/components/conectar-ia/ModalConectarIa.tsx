import { Copy, LogIn, Unplug, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { ENDERECO_CONECTOR_IA, formatarDataConexao, type ConexaoIa } from '../../contracts/conexoesIa';
import { useConexoesIa } from '../../hooks/useConexoesIa';
import { Botao } from '../ui/Botao';

interface ModalConectarIaProps {
  aoFechar: () => void;
  /** Conta logada; sem ela o modal ensina o caminho e pede para entrar. */
  uid?: string | null;
  aoEntrar?: (gatilho: HTMLButtonElement) => void;
}

const COMANDO_CLAUDE_CODE = `claude mcp add --transport http lembretes ${ENDERECO_CONECTOR_IA}`;

const PASSOS: ReadonlyArray<{ cliente: string; passos: string[]; comando?: string }> = [
  {
    cliente: 'Claude',
    passos: [
      'Abra Configurações, depois Conectores, e clique em Adicionar conector personalizado.',
      'Cole o endereço acima e salve.',
      'Entre com a sua conta do Lembretes e clique em Permitir acesso.',
    ],
  },
  {
    cliente: 'ChatGPT',
    passos: [
      'Abra Configurações, depois Conectores (ou Apps), e ligue o modo desenvolvedor.',
      'Crie um conector com o endereço acima.',
      'Entre com a sua conta do Lembretes e permita o acesso.',
    ],
  },
  {
    cliente: 'Claude Code',
    passos: ['Rode no terminal:'],
    comando: COMANDO_CLAUDE_CODE,
  },
];

async function copiar(texto: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    return false;
  }
}

function LinhaConexao({ conexao, aoDesconectar }: { conexao: ConexaoIa; aoDesconectar: (c: ConexaoIa) => Promise<void> }) {
  const [confirmando, setConfirmando] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const gatilho = useRef<HTMLButtonElement>(null);
  const cancelar = () => {
    setConfirmando(false);
    requestAnimationFrame(() => gatilho.current?.focus());
  };
  const desconectar = async () => {
    setOcupado(true);
    try {
      await aoDesconectar(conexao);
    } finally {
      setOcupado(false);
    }
  };

  return (
    <li className="flex flex-col gap-2 rounded-lg bg-subtle px-3 py-2">
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-medium text-ink">{conexao.clienteNome}</p>
          <p className="text-[11px] text-ink-secondary">
            Conectada em {formatarDataConexao(conexao.criadaEm)} · último uso: {formatarDataConexao(conexao.ultimoUsoEm)}
          </p>
        </div>
        {!confirmando && (
          <Botao ref={gatilho} variante="fantasma" onClick={() => setConfirmando(true)} aria-label={`Desconectar ${conexao.clienteNome}`}>
            <Unplug aria-hidden="true" className="h-4 w-4" /> Desconectar
          </Botao>
        )}
      </div>
      {confirmando && (
        <div role="group" aria-label={`Confirmar desconexão de ${conexao.clienteNome}`} className="flex flex-wrap items-center gap-2">
          <p className="min-w-0 flex-1 text-xs text-ink-secondary">
            {conexao.clienteNome} perde o acesso aos seus laços até você conectar de novo.
          </p>
          <Botao variante="fantasma" onClick={cancelar}>Cancelar</Botao>
          <Botao variante="perigo" disabled={ocupado} onClick={() => void desconectar()} autoFocus>
            Desconectar
          </Botao>
        </div>
      )}
    </li>
  );
}

/** Conectar IA pela conta: endereço com Copiar, passos por cliente e as conexões com Desconectar. */
export default function ModalConectarIa({ aoFechar, uid, aoEntrar }: ModalConectarIaProps) {
  const idTitulo = useId();
  const ia = useConexoesIa(uid);
  const [aviso, setAviso] = useState<{ texto: string; erro?: boolean } | null>(null);

  useEffect(() => {
    const aoTeclar = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && !ev.defaultPrevented) aoFechar();
    };
    window.addEventListener('keydown', aoTeclar);
    return () => window.removeEventListener('keydown', aoTeclar);
  }, [aoFechar]);

  const aoCopiar = async (texto: string, rotulo: string) => {
    setAviso((await copiar(texto)) ? { texto: `${rotulo} copiado.` } : { texto: 'Não deu para copiar. Selecione o texto e copie à mão.', erro: true });
  };

  const aoDesconectar = async (conexao: ConexaoIa) => {
    try {
      await ia.desconectar(conexao.id);
      setAviso({ texto: `${conexao.clienteNome} desconectado.` });
    } catch {
      setAviso({ texto: `Não deu para desconectar ${conexao.clienteNome}. Confira a internet e tente de novo.`, erro: true });
    }
  };

  return (
    <div
      onClick={aoFechar}
      className="fixed inset-0 z-50 flex items-center justify-center bg-overlay p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby={idTitulo}
    >
      <div
        onClick={(ev) => ev.stopPropagation()}
        style={{ boxShadow: 'var(--shadow-elevated)' }}
        className="flex max-h-full w-full max-w-md flex-col overflow-hidden rounded-2xl border border-border-strong bg-panel"
      >
        <div className="flex items-center justify-between border-b border-border-subtle px-5 py-3.5">
          <div>
            <h2 id={idTitulo} className="text-sm font-semibold text-ink">Conectar IA</h2>
            <p className="text-[11px] text-ink-muted">Crie e consulte laços pelo Claude ou ChatGPT, com a sua conta.</p>
          </div>
          <Botao variante="fantasma" apenasIcone aria-label="Fechar Conectar IA" onClick={aoFechar}>
            <X className="h-4 w-4" />
          </Botao>
        </div>

        <div className="space-y-5 overflow-y-auto p-5">
          <section aria-label="Endereço do conector" className="space-y-1.5">
            <h3 className="text-xs font-medium text-ink">Endereço do conector</h3>
            <div className="flex items-center gap-2">
              <code className="flex min-h-8 min-w-0 flex-1 items-center break-all rounded-lg py-1.5 bg-subtle px-2.5 text-xs text-ink">
                {ENDERECO_CONECTOR_IA}
              </code>
              <Botao variante="suave" onClick={() => void aoCopiar(ENDERECO_CONECTOR_IA, 'Endereço')} aria-label="Copiar endereço do conector">
                <Copy aria-hidden="true" className="h-4 w-4" /> Copiar
              </Botao>
            </div>
          </section>

          <section aria-label="Como conectar" className="space-y-3">
            {PASSOS.map((p) => (
              <div key={p.cliente} className="space-y-1">
                <h3 className="text-xs font-medium text-ink">{p.cliente}</h3>
                <ol className="list-decimal space-y-0.5 ps-4 text-xs text-ink-secondary">
                  {p.passos.map((passo) => <li key={passo}>{passo}</li>)}
                </ol>
                {p.comando && (
                  <div className="flex items-center gap-2">
                    <code className="min-w-0 flex-1 break-all rounded-lg bg-subtle px-2.5 py-1.5 text-[11px] text-ink">{p.comando}</code>
                    <Botao variante="suave" apenasIcone aria-label={`Copiar comando do ${p.cliente}`} onClick={() => void aoCopiar(p.comando!, 'Comando')}>
                      <Copy aria-hidden="true" className="h-4 w-4" />
                    </Botao>
                  </div>
                )}
              </div>
            ))}
          </section>

          <section aria-labelledby={`${idTitulo}-conexoes`} className="space-y-2">
            <h3 id={`${idTitulo}-conexoes`} className="text-xs font-medium text-ink">IAs conectadas</h3>
            {!uid ? (
              <div className="space-y-2 rounded-lg bg-subtle px-3 py-2.5">
                <p className="text-xs text-ink-secondary">Entre na sua conta do Lembretes para conectar uma IA. É a mesma conta que a IA vai pedir.</p>
                {aoEntrar && (
                  <Botao variante="primario" onClick={(ev) => aoEntrar(ev.currentTarget)}>
                    <LogIn aria-hidden="true" className="h-4 w-4" /> Entrar na conta
                  </Botao>
                )}
              </div>
            ) : ia.carregando ? (
              <p role="status" className="text-xs text-ink-muted">Carregando conexões…</p>
            ) : ia.erro ? (
              <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-xs text-danger">
                Não deu para ler as conexões. Confira a internet e abra de novo.
              </p>
            ) : ia.conexoes.length === 0 ? (
              <p className="text-xs text-ink-muted">Nenhuma IA conectada ainda. Siga os passos acima e ela aparece aqui.</p>
            ) : (
              <ul className="space-y-1.5">
                {ia.conexoes.map((c) => <LinhaConexao key={c.id} conexao={c} aoDesconectar={aoDesconectar} />)}
              </ul>
            )}
          </section>
        </div>

        <p role="status" aria-live="polite" className={`min-h-4 px-5 pb-3 text-[11px] ${aviso?.erro ? 'text-danger' : 'text-ink-secondary'}`}>
          {aviso?.texto}
        </p>
      </div>
    </div>
  );
}
