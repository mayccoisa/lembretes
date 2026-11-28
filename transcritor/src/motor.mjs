// ffmpeg e whisper.cpp como processos filhos. Nada de shell: argumentos em lista.
import { execFile } from 'node:child_process';
import { readFile, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { IDIOMA } from './contrato.mjs';

const executar = promisify(execFile);
const opcoes = { windowsHide: true, maxBuffer: 16 * 1024 * 1024 };

export function criarMotor({ ffmpeg, whisperCli, modelo, threads = 4 }) {
  const ffprobe = join(dirname(ffmpeg), process.platform === 'win32' ? 'ffprobe.exe' : 'ffprobe');

  return {
    async duracao(arquivo) {
      const { stdout } = await executar(ffprobe, [
        '-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', arquivo,
      ], opcoes);
      const segundos = Number.parseFloat(stdout.trim());
      if (Number.isFinite(segundos)) return segundos;
      // webm gravado pelo navegador às vezes não traz duração no cabeçalho: decodifica para medir.
      const { stderr } = await executar(ffmpeg, ['-hide_banner', '-i', arquivo, '-f', 'null', '-'], opcoes);
      const tempos = [...stderr.matchAll(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/g)];
      const ultimo = tempos.at(-1);
      if (!ultimo) throw new Error('não consegui medir a duração do áudio');
      return Number(ultimo[1]) * 3600 + Number(ultimo[2]) * 60 + Number(ultimo[3]);
    },

    async converter(entrada, saida) {
      await executar(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-i', entrada, '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', saida], opcoes);
    },

    async transcrever(wav) {
      const base = wav.replace(/\.wav$/, '');
      try {
        await executar(whisperCli, [
          '-m', modelo, '-f', wav, '-l', IDIOMA, '-t', String(threads), '-nt', '-np', '-otxt', '-of', base,
        ], { ...opcoes, cwd: dirname(whisperCli) });
        return await readFile(`${base}.txt`, 'utf8');
      } finally {
        await rm(`${base}.txt`, { force: true });
      }
    },
  };
}
