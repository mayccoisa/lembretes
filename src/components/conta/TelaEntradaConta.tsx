import { useEffect, useRef } from 'react';
import { ArrowLeft, ArrowRight, Laptop, Moon, Sun, Smartphone } from 'lucide-react';
import type { AcaoConta, OrigemFormularioConta, TelaEntradaConta as EstadoTela } from '../../contracts/entradaConta';
import type { useConta } from '../../hooks/useConta';
import { IconeLacinhoDiscreto } from '../arte/IconeLacinhoDiscreto';
import { useTelaEstreita } from '../../hooks/useTelaEstreita';
import { Botao } from '../ui/Botao';
import { FormularioConta, textosFormulario } from './FormularioConta';
import { VitrineEntrada } from './VitrineEntrada';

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
      className="grid min-h-dvh bg-panel text-ink md:grid-cols-2 celular:flex celular:flex-col">
      <div className="flex flex-col gap-6 bg-brand-soft px-6 py-6 celular:hidden sm:px-12 md:justify-between md:gap-12 md:py-12">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <span aria-hidden="true" className="grid h-8 w-8 place-items-center rounded-lg bg-panel">
            <IconeLacinhoDiscreto tamanho={20} corTracoCss="var(--text-primary)" />
          </span>
          Lembretes
        </div>
        <div className="max-w-sm space-y-4 md:my-auto">
          <VitrineEntrada className="hidden bg-panel md:block" />
          <p className="text-2xl font-semibold leading-tight tracking-tight md:text-4xl">Seus lembretes vão com você.</p>
          <p className="hidden text-sm leading-relaxed md:block">Reúna seus laços, listas e imagens em uma conta para acessar em qualquer aparelho.</p>
        </div>
      </div>

      <div className="flex min-w-0 flex-col px-6 py-4 celular:flex-1 celular:px-4 celular:pb-6 celular:pt-2 sm:px-12 md:py-8">
        <div className="flex min-h-8 items-center justify-between gap-2">
          {origem ? (
            <Botao variante="fantasma" onClick={aoVoltar}>
              <ArrowLeft aria-hidden="true" className="h-4 w-4" />{origem === 'mural' ? 'Voltar ao mural' : 'Voltar ao início'}
            </Botao>
          ) : celular ? (
            <div className="flex items-center gap-2.5 text-base font-semibold">
              <span aria-hidden="true" className="grid h-9 w-9 place-items-center rounded-[10px] bg-brand-soft">
                <IconeLacinhoDiscreto tamanho={20} corTracoCss="var(--brand-hover)" />
              </span>
              Lembretes
            </div>
          ) : <span />}
          <Botao variante="fantasma" apenasIcone onClick={aoAlternarTema}
            aria-label={tema === 'claro' ? 'Mudar para tema escuro' : 'Mudar para tema claro'}>
            {tema === 'claro' ? <Moon aria-hidden="true" className="h-4 w-4" /> : <Sun aria-hidden="true" className="h-4 w-4" />}
          </Botao>
        </div>

        <div className="mx-auto my-auto w-full max-w-sm space-y-6 py-8 celular:my-0 celular:flex celular:max-w-none celular:flex-1 celular:flex-col celular:gap-6 celular:space-y-0 celular:pb-0 celular:pt-4">
          {celular && boasVindas && <VitrineEntrada className="bg-brand-soft" />}
          <div className="space-y-2">
            <h1 ref={titulo} id="entrada-conta-titulo" tabIndex={-1} className={`font-semibold tracking-tight outline-none sm:text-3xl ${celular && boasVindas ? 'text-[28px] leading-tight' : 'text-2xl celular:text-xl'}`}>
              {texto?.titulo ?? (aguardando ? 'Abrindo Lembretes…' : (celular ? 'Seus lembretes vão com você.' : 'Boas-vindas'))}
            </h1>
            <p className="text-sm leading-relaxed text-ink-secondary celular:text-base">
              {texto?.descricao ?? (aguardando ? 'Conferindo sua sessão.' : celular ? 'Laços, listas e prints no PC e no celular, sempre na mesma conta.' : (aoContinuarLocalmente ? 'Entre para sincronizar seus lembretes ou comece neste aparelho.' : 'Entre na sua conta para ver seus lembretes.'))}
            </p>
          </div>

          {aguardando ? (
            <>
              <p role="status" className="sr-only">Conferindo sua sessão</p>
              {!origem && aoContinuarLocalmente && <Botao variante="fantasma" onClick={aoContinuarLocalmente}>{rotuloLocal}</Botao>}
            </>
          ) : boasVindas ? (
            <div className="space-y-3 celular:mt-auto">
              <Botao variante="contraste" tamanho="amplo" className="w-full justify-center" onClick={() => aoEscolher('entrar')}>
                Entrar <ArrowRight aria-hidden="true" className="h-4 w-4" />
              </Botao>
              <Botao tamanho="amplo" className="w-full justify-center" onClick={() => aoEscolher('criar')}>Criar conta</Botao>
              {aoContinuarLocalmente && (
                <div className="border-t border-border-subtle pt-3 celular:border-0 celular:pt-0">
                  <Botao variante="fantasma" tamanho="amplo" className="w-full justify-center" onClick={aoContinuarLocalmente}>
                    {celular ? <Smartphone aria-hidden="true" className="h-4 w-4" /> : <Laptop aria-hidden="true" className="h-4 w-4" />} {rotuloLocal}
                  </Botao>
                </div>
              )}
            </div>
          ) : (
            <>
              <FormularioConta key={tela} dados={dados} />
              <div className="flex flex-wrap items-center gap-2 border-t border-border-subtle pt-3">
                {tela === 'entrar' ? (
                  <><span className="text-xs text-ink-secondary">Ainda sem conta?</span>
                    <Botao variante="fantasma" disabled={dados.ocupado} onClick={() => aoEscolher('criar')}>Criar conta</Botao></>
                ) : <Botao variante="fantasma" disabled={dados.ocupado} onClick={() => aoEscolher('entrar')}>Voltar para entrar</Botao>}
              </div>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
