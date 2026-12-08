import type { ReactNode } from 'react';
import { useEntradaConta } from '../../hooks/useEntradaConta';
import { ControladorFonteWeb, fonteWebNecessaria } from '../../hooks/useFonteWeb';
import { ControladorSincronizacao } from '../../hooks/useSincronizacao';
import ContaNoMural from '../mural/ContaNoMural';
import { TelaEntradaConta } from './TelaEntradaConta';

interface Props {
  renderizarMural: (conta: ReactNode, contaIa?: { uid: string | null; aoEntrar: (gatilho: HTMLButtonElement) => void }) => ReactNode;
  sincronizacaoDisponivel: boolean;
  gatilhoCaptura: number;
  tema: 'claro' | 'escuro';
  aoAlternarTema: () => void;
}

export default function FluxoConta({ renderizarMural, sincronizacaoDisponivel, gatilhoCaptura, tema, aoAlternarTema }: Props) {
  const entrada = useEntradaConta(gatilhoCaptura);
  const { tela, origem, dados } = entrada;

  return (
    <>
      {sincronizacaoDisponivel && <ControladorSincronizacao />}
      {fonteWebNecessaria && <ControladorFonteWeb uid={dados.conta?.uid ?? null} />}
      {/* Com a entrada na frente o mural não monta: um único <main> na página e nada atrás do foco. */}
      {tela === 'mural' && renderizarMural(dados.indisponivel ? null : (
          <ContaNoMural dadosConta={dados} sincronizacaoDisponivel={sincronizacaoDisponivel} aoEntrar={entrada.entrarPeloMural} />
        ), { uid: dados.conta?.uid ?? null, aoEntrar: entrada.entrarPeloMural })}
      {tela !== 'mural' && (
        <TelaEntradaConta tela={tela} dados={dados} origem={origem} tema={tema} aoAlternarTema={aoAlternarTema}
          aoEscolher={entrada.escolher} aoContinuarLocalmente={entrada.continuarLocalmente} aoVoltar={entrada.voltar} />
      )}
    </>
  );
}
