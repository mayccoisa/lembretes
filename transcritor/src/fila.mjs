// Regras da fila, sem Firebase nem processo externo: tudo chega injetado, para o teste unitário
// trocar por memória. Quem fala com o Firebase é src/firebase.mjs; quem roda ffmpeg e
// whisper.cpp é src/motor.mjs.
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import {
  STATUS, LIMITE_SEGUNDOS, TOLERANCIA_SEGUNDOS, MAX_TENTATIVAS, LIMPEZA_HORAS,
  MENSAGEM_COTA_ESGOTADA, validarEntrada, mensagemDuracao, mesReferencia, cotaEsgotada,
} from './contrato.mjs';

/**
 * @param {object} deps
 * @param {{ reivindicar(id: string): Promise<object|null>, atualizar(id: string, campos: object): Promise<void>,
 *   listarPorStatus(status: string): Promise<{id: string, dados: object}[]>, apagar(id: string): Promise<void>,
 *   cotaDoMes(uid: string, mes: string): Promise<{plano: string, usadas: number}>,
 *   concluir(id: string, campos: object, uso: {uid: string, mes: string}): Promise<void> }} deps.repositorio
 * @param {{ baixar(caminho: string, destino: string): Promise<void>, apagar(caminho: string): Promise<void> }} deps.armazenamento
 * @param {{ duracao(arquivo: string): Promise<number>, converter(entrada: string, saida: string): Promise<void>,
 *   transcrever(wav: string): Promise<string> }} deps.motor
 * @param {string} deps.pastaTemp
 * @param {() => Date} [deps.relogio]
 * @param {{ info: Function, erro: Function }} [deps.log]
 */
export function criarFila({ repositorio, armazenamento, motor, pastaTemp, relogio = () => new Date(), log = silencioso }) {
  async function falhar(id, dados, mensagem) {
    await repositorio.atualizar(id, { status: STATUS.ERRO, erro: mensagem, atualizadoEm: relogio() });
    if (dados?.caminhoAudio) await apagarAudio(dados.caminhoAudio);
    log.info(`entrada ${id} terminou em erro: ${mensagem}`);
    return STATUS.ERRO;
  }

  async function apagarAudio(caminho) {
    try {
      await armazenamento.apagar(caminho);
    } catch (e) {
      log.erro(`não consegui apagar ${caminho}: ${e.message}`);
    }
  }

  /** Processa uma entrada da fila. Devolve o status final, ou null quando outra execução já a pegou. */
  async function processar(id) {
    const dados = await repositorio.reivindicar(id);
    if (!dados) return null;
    log.info(`entrada ${id} em transcrevendo (tentativa ${dados.tentativas ?? 1})`);

    const invalida = validarEntrada(id, dados);
    if (invalida) return falhar(id, dados, invalida);

    // Só a transcrita gasta cota: erro e recusa não contam. A fila roda uma entrada por vez, então
    // a contagem lida aqui já inclui a anterior do mesmo dono.
    const { plano, usadas } = await repositorio.cotaDoMes(dados.uid, mesReferencia(relogio()));
    if (cotaEsgotada(plano, usadas)) return falhar(id, dados, MENSAGEM_COTA_ESGOTADA);

    const extensao = dados.caminhoAudio.split('.').pop();
    const original = join(pastaTemp, `${id}.${extensao}`);
    const wav = join(pastaTemp, `${id}.16k.wav`);
    try {
      await armazenamento.baixar(dados.caminhoAudio, original);
      const duracaoReal = await motor.duracao(original);
      if (duracaoReal > LIMITE_SEGUNDOS + TOLERANCIA_SEGUNDOS) {
        return await falhar(id, dados, mensagemDuracao(duracaoReal));
      }
      await motor.converter(original, wav);
      const inicio = Date.now();
      const texto = (await motor.transcrever(wav)).trim();
      const tempoTranscricaoMs = Date.now() - inicio;
      if (!texto) return await falhar(id, dados, 'Não ouvi fala neste áudio. Grave de novo mais perto do microfone.');
      const fim = relogio();
      await repositorio.concluir(
        id,
        { status: STATUS.PRONTA, texto, duracaoReal, tempoTranscricaoMs, erro: null, atualizadoEm: fim },
        { uid: dados.uid, mes: mesReferencia(fim) },
      );
      await apagarAudio(dados.caminhoAudio);
      log.info(`entrada ${id} pronta: ${duracaoReal.toFixed(1)} s de áudio em ${tempoTranscricaoMs} ms`);
      return STATUS.PRONTA;
    } catch (e) {
      log.erro(`entrada ${id} falhou: ${e.stack ?? e.message}`);
      return falhar(id, dados, 'Não foi possível transcrever este áudio. Tente gravar de novo.');
    } finally {
      await rm(original, { force: true });
      await rm(wav, { force: true });
    }
  }

  /** Ao subir: o que ficou em transcrevendo foi interrompido. Volta para a fila até o teto de tentativas. */
  async function retomar() {
    const presas = await repositorio.listarPorStatus(STATUS.TRANSCREVENDO);
    const devolvidas = [];
    for (const { id, dados } of presas) {
      if ((dados.tentativas ?? 1) >= MAX_TENTATIVAS) {
        await falhar(id, dados, `A transcrição parou ${MAX_TENTATIVAS} vezes neste áudio. Grave de novo.`);
      } else {
        await repositorio.atualizar(id, { status: STATUS.NA_FILA, atualizadoEm: relogio() });
        devolvidas.push(id);
      }
    }
    if (presas.length) log.info(`retomada: ${devolvidas.length} de volta à fila, ${presas.length - devolvidas.length} em erro`);
    return devolvidas;
  }

  /** Apaga entradas prontas ou em erro com mais de 24 h desde a última atualização. */
  async function limpar() {
    const corte = relogio().getTime() - LIMPEZA_HORAS * 3600_000;
    const apagadas = [];
    for (const status of [STATUS.PRONTA, STATUS.ERRO]) {
      for (const { id, dados } of await repositorio.listarPorStatus(status)) {
        const quando = dados.atualizadoEm instanceof Date ? dados.atualizadoEm.getTime() : 0;
        if (quando && quando < corte) {
          if (dados.caminhoAudio) await apagarAudio(dados.caminhoAudio);
          await repositorio.apagar(id);
          apagadas.push(id);
        }
      }
    }
    if (apagadas.length) log.info(`limpeza: ${apagadas.length} entradas antigas apagadas`);
    return apagadas;
  }

  return { processar, retomar, limpar };
}

const silencioso = { info() {}, erro() {} };
