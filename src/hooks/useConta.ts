import { useEffect, useState } from 'react';
import type { AcaoConta } from '../contracts/entradaConta';
import {
  criarConta,
  entrarNaConta,
  observarConta,
  redefinirSenha,
  sairDaConta,
  type ContaLembretes,
  entrarComGoogle,
} from '../services/contaService';
import { plataformaAtual } from '../services/plataforma';

/**
 * Traduz o erro do Firebase Auth pelo código, sem depender de instanceof: o erro pode chegar
 * de outra cópia do SDK (import dinâmico) e aí a classe não bate, e a tela caía no genérico.
 */
export function mensagemDeErro(erro: unknown) {
  const codigo = typeof erro === 'object' && erro !== null && 'code' in erro ? String((erro as { code: unknown }).code) : '';
  switch (codigo) {
    case 'auth/invalid-credential':
    case 'auth/invalid-login-credentials':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'E-mail ou senha incorretos.';
    case 'auth/invalid-email': return 'Confira o e-mail digitado.';
    case 'auth/email-already-in-use': return 'Já existe uma conta com esse e-mail. Use Entrar.';
    case 'auth/weak-password': return 'Escolha uma senha mais forte.';
    case 'auth/too-many-requests': return 'Muitas tentativas. Aguarde e tente novamente.';
    case 'auth/popup-blocked': return 'O navegador bloqueou a janela do Google. Permita pop-ups para este site e tente de novo.';
    case 'auth/account-exists-with-different-credential': return 'Esse e-mail já entra com senha. Use e-mail e senha.';
    case 'auth/network-request-failed': return 'Sem conexão. Confira a internet e tente de novo.';
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'Sem conexão. Confira a internet e tente de novo.';
  return 'Não foi possível concluir. Tente de novo.';
}

export function useConta() {
  const [conta, setConta] = useState<ContaLembretes | null>(null);
  const [iniciando, setIniciando] = useState(true);
  const [indisponivel, setIndisponivel] = useState(false);
  const [acao, setAcao] = useState<AcaoConta>('entrar');
  const [email, setEmail] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');

  useEffect(() => {
    try {
      return observarConta((atual) => {
        setConta(atual);
        setIniciando(false);
      });
    } catch {
      setIndisponivel(true);
      setIniciando(false);
    }
  }, []);

  function mudarAcao(novaAcao: AcaoConta) {
    setAcao(novaAcao);
    setErro('');
    setAviso('');
  }

  async function executar(operacao: () => Promise<void>) {
    setOcupado(true);
    setErro('');
    setAviso('');
    try {
      await operacao();
    } catch (falha) {
      setErro(mensagemDeErro(falha));
    } finally {
      setOcupado(false);
    }
  }

  async function enviarSenha(senha: string) {
    const endereco = email.trim();
    await executar(async () => {
      if (acao === 'redefinir') {
        await redefinirSenha(endereco);
        setAviso('Se houver uma conta para esse e-mail, você receberá o link de redefinição.');
      } else {
        const autenticar = acao === 'criar' ? criarConta : entrarNaConta;
        await autenticar(endereco, senha);
      }
    });
  }

  function entrarGoogle() {
    return executar(async () => {
      try {
        await entrarComGoogle();
      } catch (falha) {
        // Fechar a janela do Google não é erro: a pessoa só desistiu.
        const codigo = (falha as { code?: string }).code;
        if (codigo === 'auth/popup-closed-by-user' || codigo === 'auth/cancelled-popup-request') return;
        throw falha;
      }
    });
  }

  function sair() {
    return executar(async () => {
      await sairDaConta();
      mudarAcao('entrar');
    });
  }

  return { conta, iniciando, indisponivel, acao, email, setEmail, ocupado, erro, aviso, mudarAcao, enviarSenha, entrarGoogle, googleDisponivel: plataformaAtual() === 'web', sair };
}
