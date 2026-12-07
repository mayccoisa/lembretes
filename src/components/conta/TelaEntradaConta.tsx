import { lazy, Suspense, useEffect, useRef } from 'react';
import { ArrowLeft, ArrowRight, Laptop, Moon, Sun, Smartphone } from 'lucide-react';
import type { AcaoConta, OrigemFormularioConta, TelaEntradaConta as EstadoTela } from '../../contracts/entradaConta';
import type { useConta } from '../../hooks/useConta';
import { LogoLembretes, MarcaLembretes } from '../arte/LogoLembretes';
import { useTelaEstreita } from '../../hooks/useTelaEstreita';
import { Botao } from '../ui/Botao';
import { FormularioConta, textosFormulario } from './FormularioConta';

const VitrineEntrada = lazy(() => import('./VitrineEntrada').then((m) => ({ default: m.VitrineEntrada })));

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

/**
 * Entrada: no PC largo, painel laranja clarinho com laços de exemplo à esquerda e as ações à direita;
 * em tela menor, só a coluna das ações com a logo no topo.
 */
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
      className="grid min-h-dvh bg-canvas text-ink celular:bg-panel lg:grid-cols-2 lg:bg-panel">
      <section aria-hidden="true" className="hidden flex-col bg-[var(--entrada-painel-bg)] px-14 py-10 lg:flex">
        <MarcaLembretes tamanho={32} />
        <div className="my-auto flex flex-col gap-8 py-8">
          <Suspense fallback={<div className="h-[248px] xl:h-[330px]" />}><VitrineEntrada /></Suspense>
          <div className="space-y-2.5">
            <p className="max-w-[480px] text-4xl font-semibold leading-[1.15] tracking-tight">Seus lembretes vão com você.</p>
            <p className="max-w-[440px] text-[15px] leading-relaxed text-ink-secondary">Laços, listas e prints no PC e no celular, sempre na mesma conta.</p>
          </div>
        </div>
      </section>

      <div className="flex min-w-0 flex-col px-6 py-4 celular:px-4 celular:pb-6 lg:px-8 lg:py-6">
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
        <div className="flex flex-col items-center gap-4 text-center lg:items-start lg:text-left">
          <LogoLembretes tamanho={celular ? 56 : 48} className="lg:hidden" />
          <div className="space-y-1.5">
            <h1 ref={titulo} id="entrada-conta-titulo" tabIndex={-1} className="text-2xl font-semibold tracking-tight outline-none">
              {texto?.titulo ?? (aguardando ? 'Abrindo Lembretes…' : 'Boas-vindas')}
            </h1>
            <p className="text-sm leading-relaxed text-ink-secondary celular:text-base">
              {texto?.descricao ?? (aguardando ? 'Conferindo sua sessão.' : (aoContinuarLocalmente ? `Entre para sincronizar seus lembretes ou comece neste ${celular ? 'celular' : 'computador'}.` : 'Entre na sua conta para ver seus lembretes.'))}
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
                <div aria-hidden="true" className="mt-1.5 border-t border-border-subtle" />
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
      </div>
    </main>
  );
}
