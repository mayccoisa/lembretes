import { useCallback, useEffect, useState } from 'react';
import {
  enderecoMcp,
  montarComandoClaudeCode,
  PORTA_PADRAO_MCP,
  type ClienteIa,
  type EstadoServidorMcp,
  type TokenMcp,
} from '../contracts/conectarIa';
import * as conectarIa from '../services/conectarIaService';

const NOME_TOKEN_CLAUDE_CODE = 'Claude Code';

function mensagemDe(erro: unknown): string {
  return erro instanceof Error ? erro.message : String(erro);
}

/**
 * Estado da tela Conectar IA: tokens e servidor. Lê ao abrir e relê depois de cada escrita,
 * porque criar o primeiro token liga o servidor e revogar o último desliga (RN do PRD).
 */
export function useConectarIa() {
  const disponivel = conectarIa.disponivel();
  const [tokens, setTokens] = useState<TokenMcp[]>([]);
  const [estado, setEstado] = useState<EstadoServidorMcp>({ tipo: 'desligado' });
  const [carregando, setCarregando] = useState(disponivel);
  const [erro, setErro] = useState<string | null>(null);

  const recarregar = useCallback(async () => {
    if (!disponivel) return;
    try {
      const [lista, servidor] = await Promise.all([conectarIa.listarTokens(), conectarIa.estadoServidor()]);
      setTokens(lista);
      setEstado(servidor);
      setErro(null);
    } catch (e) {
      setErro(`Não deu para ler os tokens: ${mensagemDe(e)}`);
    } finally {
      setCarregando(false);
    }
  }, [disponivel]);

  useEffect(() => {
    void recarregar();
  }, [recarregar]);

  const criar = useCallback(
    async (nome: string): Promise<TokenMcp> => {
      const novo = await conectarIa.criarToken(nome);
      await recarregar();
      return novo;
    },
    [recarregar]
  );

  const revogar = useCallback(
    async (id: string) => {
      await conectarIa.revogarToken(id);
      await recarregar();
    },
    [recarregar]
  );

  const copiarToken = useCallback((token: TokenMcp) => conectarIa.copiarTexto(token.token), []);

  /** Copia o comando do Claude Code, criando o token "Claude Code" quando ainda não existe. */
  const copiarComandoClaudeCode = useCallback(async () => {
    const existente = tokens.find((t) => t.nome.toLocaleLowerCase('pt-BR') === NOME_TOKEN_CLAUDE_CODE.toLocaleLowerCase('pt-BR'));
    const token = existente ?? (await conectarIa.criarToken(NOME_TOKEN_CLAUDE_CODE));
    const servidor = existente ? estado : await conectarIa.estadoServidor();
    if (!existente) {
      setEstado(servidor);
      setTokens(await conectarIa.listarTokens());
    }
    const endereco =
      servidor.tipo === 'ligado'
        ? servidor.endereco
        : enderecoMcp(servidor.tipo === 'portaOcupada' ? servidor.porta : PORTA_PADRAO_MCP);
    await conectarIa.copiarTexto(montarComandoClaudeCode(endereco, token.token));
  }, [tokens, estado]);

  const previaConexao = useCallback((cliente: ClienteIa) => conectarIa.previaConexao(cliente), []);

  /** Grava a configuração e relê tokens e servidor: o app pode ter criado o token da ferramenta. */
  const conectar = useCallback(
    async (cliente: ClienteIa) => {
      const resultado = await conectarIa.conectarCliente(cliente);
      await recarregar();
      return resultado;
    },
    [recarregar]
  );

  return { disponivel, mensagemIndisponivel: conectarIa.MENSAGEM_CONECTAR_IA_INDISPONIVEL, tokens, estado, carregando, erro, criar, revogar, copiarToken, copiarComandoClaudeCode, previaConexao, conectar };
}
