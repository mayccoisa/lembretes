import { useEffect, useRef, useState } from 'react';
import { Check, Pencil, Trash2, X } from 'lucide-react';
import {
  MENSAGEM_ERRO_NOME_PASTA,
  validarNomePasta,
  type ErroNomePasta,
  type Pasta,
} from '../../contracts/pastas';
import { Botao } from '../ui/Botao';
import { CampoTexto } from '../ui/CampoTexto';

interface PainelGerenciarPastasProps {
  pastas: ReadonlyArray<Pasta>;
  contarLacos: (pastaId: string) => number;
  aoCriar: (nome: string) => Promise<unknown>;
  aoRenomear: (id: string, nome: string) => Promise<unknown>;
  aoApagar: (id: string) => Promise<void>;
  aoFechar: () => void;
}

type Edicao =
  | null
  | { tipo: 'renomear'; id: string; valor: string; erro: ErroNomePasta | null }
  | { tipo: 'apagar'; id: string };

function frase(qtd: number): string {
  return qtd === 1 ? '1 laço volta' : `${qtd} laços voltam`;
}

/**
 * Painel "Gerenciar pastas": criar (campo + Enter), renomear inline e apagar com
 * confirmação que diz quantos laços voltam para Sem pasta. Carregado sob demanda.
 * Ao fechar, devolve o foco a quem estava focado quando ele abriu.
 */
export function PainelGerenciarPastas({
  pastas,
  contarLacos,
  aoCriar,
  aoRenomear,
  aoApagar,
  aoFechar,
}: PainelGerenciarPastasProps) {
  const [nomeNovo, setNomeNovo] = useState('');
  const [erroNovo, setErroNovo] = useState<ErroNomePasta | null>(null);
  const [edicao, setEdicao] = useState<Edicao>(null);
  const [ocupado, setOcupado] = useState(false);
  const [falha, setFalha] = useState<string | null>(null);
  const focoAnterior = useRef<Element | null>(typeof document === 'undefined' ? null : document.activeElement);

  useEffect(() => {
    const anterior = focoAnterior.current;
    return () => {
      if (anterior instanceof HTMLElement && anterior.isConnected) anterior.focus();
    };
  }, []);

  const executar = async (acao: () => Promise<unknown>, depois: () => void) => {
    setOcupado(true);
    setFalha(null);
    try {
      await acao();
      depois();
    } catch {
      setFalha('Não deu para salvar agora. Tente de novo em instantes.');
    } finally {
      setOcupado(false);
    }
  };

  const criar = () => {
    const resultado = validarNomePasta(nomeNovo, pastas);
    if (!resultado.ok) {
      setErroNovo(resultado.erro);
      return;
    }
    void executar(
      () => aoCriar(resultado.nome),
      () => {
        setNomeNovo('');
        setErroNovo(null);
      },
    );
  };

  const confirmarRenome = () => {
    if (edicao?.tipo !== 'renomear') return;
    const atual = pastas.find((p) => p.id === edicao.id);
    const resultado = validarNomePasta(edicao.valor, pastas, edicao.id);
    if (!resultado.ok) {
      setEdicao({ ...edicao, erro: resultado.erro });
      return;
    }
    if (atual && atual.nome === resultado.nome) {
      setEdicao(null);
      return;
    }
    void executar(() => aoRenomear(edicao.id, resultado.nome), () => setEdicao(null));
  };

  const confirmarApagar = () => {
    if (edicao?.tipo !== 'apagar') return;
    void executar(() => aoApagar(edicao.id), () => setEdicao(null));
  };

  const idErroNovo = 'erro-nova-pasta';

  return (
    <div
      role="dialog"
      aria-label="Gerenciar pastas"
      onKeyDown={(ev) => {
        if (ev.key !== 'Escape') return;
        ev.stopPropagation();
        if (edicao) setEdicao(null);
        else aoFechar();
      }}
      className="absolute left-0 top-full z-40 mt-2 w-80 rounded-xl border border-border-subtle bg-panel p-3 shadow-md celular:fixed celular:inset-x-3 celular:top-24 celular:mt-0 celular:w-auto"
    >
      <div className="flex items-center justify-between pb-2">
        <p className="text-xs font-medium text-ink-secondary celular:text-sm">Gerenciar pastas</p>
        <Botao apenasIcone variante="fantasma" aria-label="Fechar" onClick={aoFechar}>
          <X className="h-4 w-4" />
        </Botao>
      </div>

      <div className="flex flex-col gap-1 pb-3">
        <div className="flex items-center gap-1">
          <CampoTexto
            autoFocus
            value={nomeNovo}
            placeholder="Nome da pasta nova"
            aria-label="Nome da pasta nova"
            aria-invalid={erroNovo ? true : undefined}
            aria-describedby={erroNovo ? idErroNovo : undefined}
            onChange={(ev) => {
              setNomeNovo(ev.target.value);
              if (erroNovo) setErroNovo(null);
            }}
            onKeyDown={(ev) => {
              if (ev.key === 'Enter') criar();
            }}
            className="flex-1"
          />
          <Botao variante="primario" disabled={ocupado} onClick={criar}>
            Criar pasta
          </Botao>
        </div>
        {erroNovo && (
          <p id={idErroNovo} className="px-1 text-[11px] text-danger celular:text-xs">
            {MENSAGEM_ERRO_NOME_PASTA[erroNovo]}
          </p>
        )}
      </div>

      {pastas.length === 0 ? (
        <p className="px-1 pb-1 text-xs text-ink-muted celular:text-sm">
          Nenhuma pasta ainda. Crie uma para separar laços por lugar, como Casa ou Trabalho.
        </p>
      ) : (
        <ul className="flex max-h-72 flex-col gap-1 overflow-auto">
          {pastas.map((pasta) => (
            <li key={pasta.id}>
              {edicao?.tipo === 'renomear' && edicao.id === pasta.id ? (
                <div className="flex flex-col gap-1">
                  <div className="flex items-center gap-1">
                    <CampoTexto
                      autoFocus
                      value={edicao.valor}
                      aria-label={`Novo nome da pasta ${pasta.nome}`}
                      aria-invalid={edicao.erro ? true : undefined}
                      aria-describedby={edicao.erro ? `erro-pasta-${pasta.id}` : undefined}
                      onChange={(ev) => setEdicao({ ...edicao, valor: ev.target.value, erro: null })}
                      onKeyDown={(ev) => {
                        if (ev.key === 'Enter') confirmarRenome();
                      }}
                      className="flex-1"
                    />
                    <Botao apenasIcone variante="primario" aria-label="Salvar nome" disabled={ocupado} onClick={confirmarRenome}>
                      <Check className="h-4 w-4" />
                    </Botao>
                    <Botao apenasIcone variante="fantasma" aria-label="Cancelar" onClick={() => setEdicao(null)}>
                      <X className="h-4 w-4" />
                    </Botao>
                  </div>
                  {edicao.erro && (
                    <p id={`erro-pasta-${pasta.id}`} className="px-1 text-[11px] text-danger celular:text-xs">
                      {MENSAGEM_ERRO_NOME_PASTA[edicao.erro]}
                    </p>
                  )}
                </div>
              ) : edicao?.tipo === 'apagar' && edicao.id === pasta.id ? (
                <div className="flex flex-col gap-2 rounded-lg bg-subtle p-2">
                  <p className="text-xs text-ink celular:text-sm">
                    Apagar a pasta {pasta.nome}?{' '}
                    {contarLacos(pasta.id) === 0
                      ? 'Ela está vazia.'
                      : `${frase(contarLacos(pasta.id))} para Sem pasta.`}
                  </p>
                  <div className="flex justify-end gap-1">
                    <Botao variante="fantasma" autoFocus onClick={() => setEdicao(null)}>
                      Cancelar
                    </Botao>
                    <Botao variante="perigo" disabled={ocupado} onClick={confirmarApagar}>
                      Apagar pasta
                    </Botao>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-1">
                  <span className="min-w-0 flex-1 truncate px-2 text-xs text-ink celular:text-sm">{pasta.nome}</span>
                  <span className="shrink-0 text-[11px] text-ink-muted celular:text-xs">{contarLacos(pasta.id)}</span>
                  <Botao
                    apenasIcone
                    variante="fantasma"
                    aria-label={`Renomear a pasta ${pasta.nome}`}
                    onClick={() => setEdicao({ tipo: 'renomear', id: pasta.id, valor: pasta.nome, erro: null })}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </Botao>
                  <Botao
                    apenasIcone
                    variante="fantasma"
                    aria-label={`Apagar a pasta ${pasta.nome}`}
                    onClick={() => setEdicao({ tipo: 'apagar', id: pasta.id })}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Botao>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {falha && <p role="alert" className="px-1 pt-2 text-[11px] text-danger celular:text-xs">{falha}</p>}
    </div>
  );
}
