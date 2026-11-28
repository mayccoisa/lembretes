// Log em arquivo rotativo por tamanho: transcritor.log e até 4 anteriores de 1 MB.
import { appendFileSync, existsSync, mkdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';

export function criarLog(pasta, { limiteBytes = 1024 * 1024, guardar = 4, eco = false } = {}) {
  mkdirSync(pasta, { recursive: true });
  const arquivo = join(pasta, 'transcritor.log');

  function girar() {
    if (!existsSync(arquivo) || statSync(arquivo).size < limiteBytes) return;
    rmSync(`${arquivo}.${guardar}`, { force: true });
    for (let i = guardar - 1; i >= 1; i--) if (existsSync(`${arquivo}.${i}`)) renameSync(`${arquivo}.${i}`, `${arquivo}.${i + 1}`);
    renameSync(arquivo, `${arquivo}.1`);
  }

  function escrever(nivel, mensagem) {
    const linha = `${new Date().toISOString()} ${nivel} ${mensagem}\n`;
    try {
      girar();
      appendFileSync(arquivo, linha, 'utf8');
    } catch {
      // log nunca derruba o serviço
    }
    if (eco) process.stdout.write(linha);
  }

  return { arquivo, info: (m) => escrever('INFO', m), erro: (m) => escrever('ERRO', m) };
}
