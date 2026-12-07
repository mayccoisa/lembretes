// Configuração: variáveis de ambiente vencem o config.json de %LOCALAPPDATA%\lembretes-transcritor.
// O config.json guarda só caminhos (ffmpeg, whisper-cli, modelo, conta de serviço opcional), nunca o segredo.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

export function lerConfiguracao(env = process.env) {
  const pasta = env.TRANSCRITOR_PASTA ?? join(env.LOCALAPPDATA ?? tmpdir(), 'lembretes-transcritor');
  const arquivo = join(pasta, 'config.json');
  const json = existsSync(arquivo) ? JSON.parse(readFileSync(arquivo, 'utf8').replace(/^﻿/, '')) : {};
  const noEmulador = Boolean(env.FIRESTORE_EMULATOR_HOST);
  const projectId = env.TRANSCRITOR_PROJETO ?? (noEmulador ? 'demo-lembretes' : json.projeto);
  const config = {
    pasta,
    pastaTemp: join(pasta, 'temp'),
    projectId,
    bucket: env.TRANSCRITOR_BUCKET ?? (noEmulador ? `${projectId}.appspot.com` : json.bucket),
    ffmpeg: env.TRANSCRITOR_FFMPEG ?? json.ffmpeg,
    whisperCli: env.TRANSCRITOR_WHISPER ?? json.whisperCli,
    modelo: env.TRANSCRITOR_MODELO ?? json.modelo ?? join(pasta, 'modelos', 'ggml-large-v3-turbo-q5_0.bin'),
    credencial: env.GOOGLE_APPLICATION_CREDENTIALS ?? json.credencial,
    noEmulador,
  };
  const faltando = ['projectId', 'bucket', 'ffmpeg', 'whisperCli'].filter((c) => !config[c]);
  // Sem caminho de credencial vale a credencial padrão do Google (gcloud auth application-default login).
  if (faltando.length) throw new Error(`Configuração incompleta em ${arquivo}: falta ${faltando.join(', ')}`);
  return config;
}
