import { CircleCheck, Copy, Laptop, Plus, Power, SquareTerminal, TriangleAlert, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import {
  mascararToken,
  rotuloUltimoUso,
  SUGESTOES_NOME_TOKEN,
  TAMANHO_MAXIMO_NOME_TOKEN,
  validarNomeToken,
  type ClienteIa,
  type PreviaConexaoCliente,
  type EstadoServidorMcp,
  type TokenMcp,
} from '../../contracts/conectarIa';
import { useConectarIa } from '../../hooks/useConectarIa';
import { Botao } from '../ui/Botao';
import { CampoTexto } from '../ui/CampoTexto';

interface ModalConectarIaProps {
  aoFechar: () => void;
}

function mensagemDe(erro: unknown): string {
  return erro instanceof Error ? erro.message : String(erro);
}

function FaixaEstado({ estado }: { estado: EstadoServidorMcp }) {
  const base = 'flex items-center gap-2 rounded-lg px-3 py-2 text-xs';
  if (estado.tipo === 'ligado') {
    const hostPorta = estado.endereco.replace(/^https?:\/\//, '').replace(/\/mcp$/, '');
    return (
      <p className={`${base} bg-success-bg text-success-ink`}>
        <CircleCheck aria-hidden="true" className="h-4 w-4 shrink-0" /> Servidor ligado em {hostPorta}
      </p>
    );
  }
  if (estado.tipo === 'portaOcupada') {
    return (
      <p className={`${base} bg-warning-bg text-warning-ink`}>
        <TriangleAlert aria-hidden="true" className="h-4 w-4 shrink-0" /> Porta ocupada: a {estado.porta} está em uso por
        {estado.outroLembretes ? ' outro Lembretes aberto.' : ' outro programa.'}
      </p>
    );
  }
  if (estado.tipo === 'erro') {
    return (
      <p className={`${base} bg-danger-soft text-danger`}>
        <TriangleAlert aria-hidden="true" className="h-4 w-4 shrink-0" /> Servidor com erro: {estado.mensagem}
      </p>
    );
  }
  return (
    <p className={`${base} bg-subtle text-ink-secondary`}>
      <Power aria-hidden="true" className="h-4 w-4 shrink-0" /> Desligado: crie um token ou conecte uma ferramenta
    </p>
  );
}

function CartaoFerramenta({ icone, nome, dica, acao }: { icone: ReactNode; nome: string; dica: string; acao: ReactNode }) {
  return (
    <li className="flex items-center gap-3 rounded-xl border border-border-subtle bg-subtle/50 p-3">
      <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-panel text-ink-secondary">
        {icone}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold text-ink">{nome}</p>
        <p className="text-[11px] text-ink-secondary">{dica}</p>
      </div>
      {acao}
    </li>
  );
}

function FormNovoToken({
  ativos,
  aoCriar,
  aoCancelar,
}: {
  ativos: readonly TokenMcp[];
  aoCriar: (nome: string) => Promise<void>;
  aoCancelar: () => void;
}) {
  const id = useId();
  const [nome, setNome] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [gravando, setGravando] = useState(false);
  const livres = SUGESTOES_NOME_TOKEN.filter((s) => !ativos.some((t) => t.nome === s));

  const enviar = async (ev?: FormEvent) => {
    ev?.preventDefault();
    const problema = validarNomeToken(nome, ativos);
    if (problema) {
      setErro(problema);
      return;
    }
    setGravando(true);
    try {
      await aoCriar(nome);
    } catch (e) {
      setErro(`Não deu para criar o token: ${mensagemDe(e)}`);
      setGravando(false);
    }
  };

  return (
    <form onSubmit={(ev) => void enviar(ev)} className="space-y-2 rounded-xl border border-border-subtle bg-subtle/50 p-3">
      <label htmlFor={`${id}-nome`} className="text-xs font-medium text-ink">
        Nome do token
      </label>
      <div className="flex items-center gap-2">
        <CampoTexto
          id={`${id}-nome`}
          autoFocus
          value={nome}
          maxLength={TAMANHO_MAXIMO_NOME_TOKEN * 2}
          placeholder="Ex.: Claude Desktop"
          aria-invalid={erro ? true : undefined}
          aria-describedby={erro ? `${id}-erro` : undefined}
          onChange={(ev) => {
            setNome(ev.target.value);
            setErro(null);
          }}
          className="flex-1"
        />
        <Botao type="submit" variante="primario" disabled={gravando}>
          Criar token
        </Botao>
        <Botao type="button" variante="fantasma" onClick={aoCancelar}>
          Cancelar
        </Botao>
      </div>
      {erro && (
        <p id={`${id}-erro`} role="alert" className="text-[11px] text-danger">
          {erro}
        </p>
      )}
      {livres.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-ink-muted">Sugestões:</span>
          {livres.map((s) => (
            <Botao key={s} type="button" variante="suave" onClick={() => setNome(s)}>
              {s}
            </Botao>
          ))}
        </div>
      )}
    </form>
  );
}

function LinhaToken({
  token,
  aoCopiar,
  aoRevogar,
}: {
  token: TokenMcp;
  aoCopiar: () => void;
  aoRevogar: () => Promise<void>;
}) {
  const [confirmando, setConfirmando] = useState(false);
  const [revogando, setRevogando] = useState(false);
  const gatilho = useRef<HTMLButtonElement>(null);

  const voltarFoco = useRef(false);

  // UX-45: ao cancelar a confirmação o foco volta ao Revogar da linha.
  useEffect(() => {
    if (confirmando || !voltarFoco.current) return;
    voltarFoco.current = false;
    gatilho.current?.focus();
  }, [confirmando]);

  const cancelar = () => {
    voltarFoco.current = true;
    setConfirmando(false);
  };

  if (confirmando) {
    return (
      <li
        className="space-y-2 rounded-lg bg-danger-soft px-3 py-2.5"
        onKeyDown={(ev) => {
          if (ev.key !== 'Escape') return;
          ev.preventDefault();
          cancelar();
        }}
      >
        <p className="text-xs text-ink">
          Revogar <span className="font-semibold">{token.nome}</span>? A ferramenta que usa este token perde o acesso agora.
        </p>
        <div className="flex gap-2">
          <Botao
            variante="perigoSobreAlerta"
            autoFocus
            disabled={revogando}
            onClick={() => {
              setRevogando(true);
              void aoRevogar().catch(() => setRevogando(false));
            }}
          >
            Revogar
          </Botao>
          <Botao variante="fantasma" onClick={cancelar}>
            Cancelar
          </Botao>
        </div>
      </li>
    );
  }

  return (
    <li className="flex items-center gap-3 py-2">
      <div className="min-w-0 flex-1">
        <p className="truncate text-xs font-medium text-ink">{token.nome}</p>
        <p className="text-[11px] text-ink-secondary">
          <span className="font-mono">{mascararToken(token.token)}</span> · {rotuloUltimoUso(token.ultimoUsoEm)}
        </p>
      </div>
      <Botao variante="suave" onClick={aoCopiar} aria-label={`Copiar token ${token.nome}`}>
        <Copy aria-hidden="true" className="h-3.5 w-3.5" /> Copiar
      </Botao>
      <Botao ref={gatilho} variante="fantasma" onClick={() => setConfirmando(true)} aria-label={`Revogar token ${token.nome}`}>
        Revogar
      </Botao>
    </li>
  );
}

const FERRAMENTAS: ReadonlyArray<{ cliente: ClienteIa; nome: string; dica: string; icone: ReactNode }> = [
  { cliente: 'claudeDesktop', nome: 'Claude Desktop', dica: 'Grava a configuração e pede para reabrir.', icone: <Laptop className="h-4 w-4" /> },
  { cliente: 'codex', nome: 'Codex', dica: 'Grava a configuração do Codex neste PC.', icone: <SquareTerminal className="h-4 w-4" /> },
];

/**
 * Tela Conectar IA (fatia 4): estado do servidor local, conexão em um clique e tokens.
 * Carrega sob demanda pelo menu de três pontos. No /app web mostra só o aviso (CA-14).
 */
export default function ModalConectarIa({ aoFechar }: ModalConectarIaProps) {
  const idTitulo = useId();
  const ia = useConectarIa();
  const [criando, setCriando] = useState(false);
  const [aviso, setAviso] = useState<{ texto: string; erro?: boolean } | null>(null);

  useEffect(() => {
    const aoTeclar = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && !ev.defaultPrevented) aoFechar();
    };
    window.addEventListener('keydown', aoTeclar);
    return () => window.removeEventListener('keydown', aoTeclar);
  }, [aoFechar]);

  const executar = async (acao: () => Promise<unknown>, sucesso: string) => {
    try {
      await acao();
      setAviso({ texto: sucesso });
    } catch (e) {
      setAviso({ texto: mensagemDe(e), erro: true });
    }
  };

  const [confirmando, setConfirmando] = useState<{ cliente: ClienteIa; nome: string; previa: PreviaConexaoCliente } | null>(null);
  const [gravando, setGravando] = useState(false);

  /** Primeiro mostra onde grava e o trecho; só grava depois do Gravar configuração. */
  const pedirConexao = async (cliente: ClienteIa, nome: string) => {
    try {
      setAviso(null);
      setConfirmando({ cliente, nome, previa: await ia.previaConexao(cliente) });
    } catch (e) {
      setAviso({ texto: mensagemDe(e), erro: true });
    }
  };

  const confirmarConexao = async () => {
    if (!confirmando) return;
    setGravando(true);
    try {
      const r = await ia.conectar(confirmando.cliente);
      setAviso({ texto: r.backup ? `${r.mensagem} A configuração anterior ficou em ${r.backup}.` : r.mensagem });
      setConfirmando(null);
    } catch (e) {
      setAviso({ texto: mensagemDe(e), erro: true });
    } finally {
      setGravando(false);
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
            <h2 id={idTitulo} className="text-sm font-semibold text-ink">
              Conectar IA
            </h2>
            <p className="text-[11px] text-ink-muted">A IA lê e escreve seus laços pelo Lembretes deste PC.</p>
          </div>
          <Botao variante="fantasma" apenasIcone aria-label="Fechar Conectar IA" onClick={aoFechar}>
            <X className="h-4 w-4" />
          </Botao>
        </div>

        {!ia.disponivel ? (
          <div className="space-y-4 p-5">
            <p className="flex items-center gap-2 rounded-lg bg-subtle px-3 py-2 text-xs text-ink-secondary">
              <Laptop aria-hidden="true" className="h-4 w-4 shrink-0" /> {ia.mensagemIndisponivel}
            </p>
            <div className="flex justify-end">
              <Botao variante="suave" onClick={aoFechar}>
                Fechar
              </Botao>
            </div>
          </div>
        ) : (
          <div className="space-y-5 overflow-y-auto p-5">
            {ia.carregando ? (
              <p className="text-xs text-ink-muted">Lendo os tokens…</p>
            ) : ia.erro ? (
              <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-xs text-danger">
                {ia.erro}
              </p>
            ) : (
              <FaixaEstado estado={ia.estado} />
            )}

            <section aria-labelledby={`${idTitulo}-um-clique`} className="space-y-2">
              <h3 id={`${idTitulo}-um-clique`} className="text-xs font-semibold text-ink">
                Conectar em um clique
              </h3>
              <ul className="space-y-2">
                {FERRAMENTAS.map((f) => (
                  <CartaoFerramenta
                    key={f.cliente}
                    icone={f.icone}
                    nome={f.nome}
                    dica={f.dica}
                    acao={
                      <Botao variante="primario" onClick={() => void pedirConexao(f.cliente, f.nome)} aria-label={`Conectar ${f.nome}`}>
                        Conectar
                      </Botao>
                    }
                  />
                ))}
                {confirmando && (
                  <li aria-label={`Confirmar conexão do ${confirmando.nome}`} className="space-y-2 rounded-xl bg-subtle p-3 text-xs text-ink-secondary">
                    {confirmando.previa.caminho ? (
                      <p>
                        {confirmando.previa.existe ? 'Vou acrescentar o Lembretes em ' : 'Vou criar '}
                        <span className="break-all font-medium text-ink">{confirmando.previa.caminho}</span>
                        {confirmando.previa.existe ? ', guardando uma cópia .bak antes. As outras entradas ficam como estão.' : '.'}
                      </p>
                    ) : (
                      <p>Não achei o {confirmando.nome} neste PC. Instale e abra uma vez, ou cole o trecho abaixo na configuração dele.</p>
                    )}
                    <pre className="overflow-x-auto rounded-lg bg-panel p-2 font-mono text-[11px] text-ink">{confirmando.previa.trecho}</pre>
                    <div className="flex justify-end gap-2">
                      <Botao variante="fantasma" onClick={() => setConfirmando(null)}>
                        Cancelar
                      </Botao>
                      {confirmando.previa.caminho && (
                        <Botao variante="primario" disabled={gravando} onClick={() => void confirmarConexao()}>
                          Gravar configuração
                        </Botao>
                      )}
                    </div>
                  </li>
                )}
                <CartaoFerramenta
                  icone={<SquareTerminal className="h-4 w-4" />}
                  nome="Claude Code"
                  dica="Cole o comando no terminal."
                  acao={
                    <Botao
                      variante="suave"
                      onClick={() => void executar(ia.copiarComandoClaudeCode, 'Comando do Claude Code copiado.')}
                    >
                      <Copy aria-hidden="true" className="h-3.5 w-3.5" /> Copiar comando
                    </Botao>
                  }
                />
              </ul>
            </section>

            <section aria-labelledby={`${idTitulo}-tokens`} className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 id={`${idTitulo}-tokens`} className="text-xs font-semibold text-ink">
                  Tokens
                </h3>
                {!criando && (
                  <Botao variante="fantasma" onClick={() => setCriando(true)}>
                    <Plus aria-hidden="true" className="h-3.5 w-3.5" /> Novo token
                  </Botao>
                )}
              </div>
              {criando && (
                <FormNovoToken
                  ativos={ia.tokens}
                  aoCancelar={() => setCriando(false)}
                  aoCriar={async (nome) => {
                    const novo = await ia.criar(nome);
                    setCriando(false);
                    setAviso({ texto: `Token ${novo.nome} criado.` });
                  }}
                />
              )}
              {!ia.carregando && ia.tokens.length === 0 && !criando ? (
                <p className="text-[11px] text-ink-secondary">
                  Nenhum token ainda. Crie o primeiro ou conecte uma ferramenta acima.
                </p>
              ) : (
                <ul className="divide-y divide-border-subtle">
                  {ia.tokens.map((t) => (
                    <LinhaToken
                      key={t.id}
                      token={t}
                      aoCopiar={() => void executar(() => ia.copiarToken(t), `Token ${t.nome} copiado.`)}
                      aoRevogar={async () => {
                        try {
                          await ia.revogar(t.id);
                          setAviso({ texto: `Token ${t.nome} revogado.` });
                        } catch (e) {
                          setAviso({ texto: `Não deu para revogar: ${mensagemDe(e)}`, erro: true });
                          throw e;
                        }
                      }}
                    />
                  ))}
                </ul>
              )}
            </section>

            <p role="status" aria-live="polite" className={`min-h-4 text-[11px] ${aviso?.erro ? 'text-danger' : 'text-ink-secondary'}`}>
              {aviso?.texto}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
