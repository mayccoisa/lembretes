import { useEffect, useRef, useState } from 'react';
import { resolverTelaEntradaConta, type AcaoConta, type OrigemFormularioConta } from '../contracts/entradaConta';
import { guardarBoasVindasConcluidas, lerBoasVindasConcluidas } from '../services/preferenciaEntradaConta';
import { recursosDaPlataforma } from '../services/plataforma';
import { useConta } from './useConta';

const { contaObrigatoria } = recursosDaPlataforma();

export function useEntradaConta(gatilhoCaptura: number) {
  const dados = useConta();
  const [origem, setOrigem] = useState<OrigemFormularioConta | null>(null);
  const [concluiuBoasVindas, setConcluiuBoasVindas] = useState(lerBoasVindasConcluidas);
  const [capturaAtiva, setCapturaAtiva] = useState(false);
  const ultimaCaptura = useRef(0);
  const gatilhoMural = useRef<HTMLButtonElement | null>(null);
  const novaCaptura = gatilhoCaptura !== ultimaCaptura.current;
  const contaConectada = Boolean(dados.conta);

  const tela = resolverTelaEntradaConta({
    contaConectada, restaurandoSessao: dados.iniciando, contaIndisponivel: dados.indisponivel,
    concluiuBoasVindas, origemFormulario: origem, acao: dados.acao,
    capturaRapida: novaCaptura || (capturaAtiva && !origem),
    contaObrigatoria,
  });

  useEffect(() => {
    if (!novaCaptura) return;
    ultimaCaptura.current = gatilhoCaptura;
    gatilhoMural.current = null;
    setCapturaAtiva(true);
    setOrigem(null);
  }, [gatilhoCaptura, novaCaptura]);

  useEffect(() => {
    if (!contaConectada) return;
    if (!concluiuBoasVindas) {
      guardarBoasVindasConcluidas();
      setConcluiuBoasVindas(true);
    }
    setOrigem(null);
  }, [contaConectada, concluiuBoasVindas]);

  useEffect(() => {
    if (tela !== 'mural' || novaCaptura) return;
    const gatilho = gatilhoMural.current;
    gatilhoMural.current = null;
    if (!gatilho) return;
    // O mural desmonta enquanto a entrada está na frente: o botão da conta é outro nó ao voltar.
    const alvo = gatilho.isConnected ? gatilho : document.querySelector<HTMLButtonElement>('[data-gatilho-conta]');
    alvo?.focus();
  }, [tela, novaCaptura]);

  function escolher(acao: AcaoConta) {
    if (!origem) setOrigem('boas-vindas');
    dados.mudarAcao(acao);
  }

  function entrarPeloMural(gatilho: HTMLButtonElement) {
    gatilhoMural.current = gatilho;
    setOrigem('mural');
    dados.mudarAcao('entrar');
  }

  function continuarLocalmente() {
    guardarBoasVindasConcluidas();
    setConcluiuBoasVindas(true);
    setOrigem(null);
  }

  function voltar() {
    setOrigem(null);
    if (!dados.ocupado) dados.mudarAcao('entrar');
  }

  return {
    dados, tela, origem, escolher, entrarPeloMural, voltar,
    continuarLocalmente: contaObrigatoria ? undefined : continuarLocalmente,
  };
}
