import type { ReactNode } from 'react';
import { useEntradaConta } from '../../hooks/useEntradaConta';
import { ControladorSincronizacao } from '../../hooks/useSincronizacao';
import ContaNoMural from '../mural/ContaNoMural';
import { TelaEntradaConta } from './TelaEntradaConta';

interface Props {
  renderizarMural: (conta: ReactNode) => ReactNode;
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
      <div hidden={tela !== 'mural'}>
        {renderizarMural(dados.indisponivel ? null : (
          <ContaNoMural dadosConta={dados} sincronizacaoDisponivel={sincronizacaoDisponivel} aoEntrar={entrada.entrarPeloMural} />
        ))}
      </div>
      {tela !== 'mural' && (
        <TelaEntradaConta tela={tela} dados={dados} origem={origem} tema={tema} aoAlternarTema={aoAlternarTema}
          aoEscolher={entrada.escolher} aoContinuarLocalmente={entrada.continuarLocalmente} aoVoltar={entrada.voltar} />
      )}
    </>
  );
}
