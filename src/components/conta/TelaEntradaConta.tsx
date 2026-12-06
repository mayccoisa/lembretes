import { useEffect, useRef } from 'react';
import { ArrowLeft, ArrowRight, Laptop, Moon, Sun, Smartphone } from 'lucide-react';
import type { AcaoConta, OrigemFormularioConta, TelaEntradaConta as EstadoTela } from '../../contracts/entradaConta';
import type { useConta } from '../../hooks/useConta';
import { LogoLembretes } from '../arte/LogoLembretes';
import { useTelaEstreita } from '../../hooks/useTelaEstreita';
import { Botao } from '../ui/Botao';
import { FormularioConta, textosFormulario } from './FormularioConta';

interface Props {
  tela: Exclude<EstadoTela, 'mural'>;
  dados: ReturnType<typeof useConta>;
  origem: OrigemFormularioConta | null;
  tema: 'claro' | 'escuro';
  aoAlternarTema: () => void;
  aoEscolher: (acao: AcaoConta) => void;
  aoContinuarLocalmente?: () => void;
  aoVoltar: () => void;
}

/** Entrada em coluna única: logo, título curto e as ações, sem painel decorativo. */
export function TelaEntradaConta({ tela, dados, origem, tema, aoAlternarTema, aoEscolher, aoContinuarLocalmente, aoVoltar }: Props) {
  const titulo = useRef<HTMLHeadingElement>(null);
  const celular = useTelaEstreita();
  const rotuloLocal = celular ? 'Usar sem conta neste celular' : 'Continuar neste computador';
  const boasVindas = tela === 'boas-vindas';
  const aguardando = tela === 'aguardando';
  const texto = boasVindas || aguardando ? null : textosFormulario[tela];

  useEffect(() => { if (boasVindas) titulo.current?.focus(); }, [boasVindas]);

  return (
    <main aria-labelledby="entrada-conta-titulo"
      onKeyDown={(evento) => {
        if (evento.key === 'Escape' && origem) {
          evento.preventDefault();
          aoVoltar();
        }
      }}
      className="flex min-h-dvh flex-col bg-canvas px-6 py-4 text-ink celular:bg-panel celular:px-4 celular:pb-6">
      <div className="flex min-h-8 items-center justify-between gap-2">
        {origem ? (
          <Botao variante="fantasma" onClick={aoVoltar}>
            <ArrowLeft aria-hidden="true" className="h-4 w-4" />{origem === 'mural' ? 'Voltar ao mural' : 'Voltar ao início'}
          </Botao>
        ) : <span />}
        <Botao variante="fantasma" apenasIcone onClick={aoAlternarTema}
          aria-label={tema === 'claro' ? 'Mudar para tema escuro' : 'Mudar para tema claro'}>
          {tema === 'claro' ? <Moon aria-hidden="true" className="h-4 w-4" /> : <Sun aria-hidden="true" className="h-4 w-4" />}
        </Botao>
      </div>

      <div className="mx-auto my-auto flex w-full max-w-[360px] flex-col gap-8 py-10 celular:my-0 celular:max-w-none celular:flex-1 celular:pb-0 celular:pt-8">
        <div className="flex flex-col items-center gap-4 text-center">
          <LogoLembretes tamanho={celular ? 56 : 48} />
          <div className="space-y-1.5">
            <h1 ref={titulo} id="entrada-conta-titulo" tabIndex={-1} className="text-2xl font-semibold tracking-tight outline-none">
              {texto?.titulo ?? (aguardando ? 'Abrindo Lembretes…' : 'Entrar no Lembretes')}
            </h1>
            <p className="text-sm leading-relaxed text-ink-secondary celular:text-base">
              {texto?.descricao ?? (aguardando ? 'Conferindo sua sessão.' : 'Seus laços no computador e no celular, na mesma conta.')}
            </p>
          </div>
        </div>

        {aguardando ? (
          <>
            <p role="status" className="sr-only">Conferindo sua sessão</p>
            {!origem && aoContinuarLocalmente && (
              <Botao variante="fantasma" className="self-center" onClick={aoContinuarLocalmente}>{rotuloLocal}</Botao>
            )}
          </>
        ) : boasVindas ? (
          <div className="flex flex-col gap-2.5 celular:mt-auto">
            <Botao variante="primario" tamanho="amplo" className="w-full justify-center" onClick={() => aoEscolher('entrar')}>
              Entrar <ArrowRight aria-hidden="true" className="h-4 w-4" />
            </Botao>
            <Botao tamanho="amplo" className="w-full justify-center" onClick={() => aoEscolher('criar')}>Criar conta</Botao>
            {aoContinuarLocalmente && (
              <>
                <div aria-hidden="true" className="my-2 flex items-center gap-3 text-xs text-ink-muted">
                  <span className="h-px flex-1 bg-border-subtle" />ou<span className="h-px flex-1 bg-border-subtle" />
                </div>
                <Botao variante="fantasma" tamanho="amplo" className="w-full justify-center" onClick={aoContinuarLocalmente}>
                  {celular ? <Smartphone aria-hidden="true" className="h-4 w-4" /> : <Laptop aria-hidden="true" className="h-4 w-4" />} {rotuloLocal}
                </Botao>
              </>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <FormularioConta key={tela} dados={dados} />
            <p className="flex flex-wrap items-center justify-center gap-1 text-xs text-ink-secondary">
              {tela === 'entrar' ? (
                <>Ainda sem conta?
                  <Botao variante="fantasma" className="px-1.5" disabled={dados.ocupado} onClick={() => aoEscolher('criar')}>Criar conta</Botao></>
              ) : <Botao variante="fantasma" disabled={dados.ocupado} onClick={() => aoEscolher('entrar')}>Voltar para entrar</Botao>}
            </p>
          </div>
        )}
      </div>
    </main>
  );
}
