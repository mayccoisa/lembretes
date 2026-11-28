// Ponto de entrada: retoma o que ficou preso, limpa o antigo e escuta a fila, uma entrada por vez.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { lerConfiguracao } from './configuracao.mjs';
import { criarLog } from './log.mjs';
import { criarMotor } from './motor.mjs';
import { criarFila } from './fila.mjs';
import { conectar, criarRepositorio, criarArmazenamento } from './firebase.mjs';

const config = lerConfiguracao();
if (config.credencial && !process.env.GOOGLE_APPLICATION_CREDENTIALS) process.env.GOOGLE_APPLICATION_CREDENTIALS = config.credencial;
mkdirSync(config.pastaTemp, { recursive: true });
const log = criarLog(config.pasta, { eco: process.stdout.isTTY || process.env.TRANSCRITOR_ECO === '1' });
const arquivoEstado = join(config.pasta, 'estado.json');

/** A bandeja lê este arquivo para mostrar o estado. */
function estado(situacao, detalhe = '') {
  try {
    writeFileSync(arquivoEstado, JSON.stringify({ situacao, detalhe, pid: process.pid, em: new Date().toISOString() }));
  } catch {
    // estado é só vitrine
  }
}

const { db, balde } = conectar(config);
const repositorio = criarRepositorio(db);
const fila = criarFila({
  repositorio,
  armazenamento: criarArmazenamento(balde),
  motor: criarMotor(config),
  pastaTemp: config.pastaTemp,
  log,
});

const pendentes = new Set();
let trabalhando = false;

async function drenar() {
  if (trabalhando) return;
  trabalhando = true;
  try {
    while (pendentes.size) {
      const [id] = pendentes;
      pendentes.delete(id);
      estado('transcrevendo', id);
      try {
        await fila.processar(id);
      } catch (e) {
        log.erro(`falha ao processar ${id}: ${e.stack ?? e.message}`);
      }
    }
  } finally {
    trabalhando = false;
    estado('ocioso');
  }
}

log.info(`transcritor subiu (pid ${process.pid}, projeto ${config.projectId}${config.noEmulador ? ', emulador' : ''})`);
estado('iniciando');
await fila.retomar();
await fila.limpar();
const limpeza = setInterval(() => fila.limpar().catch((e) => log.erro(`limpeza: ${e.message}`)), 3600_000);

const parar = repositorio.escutarFila((ids) => {
  for (const id of ids) pendentes.add(id);
  drenar();
}, (e) => {
  log.erro(`escuta da fila caiu: ${e.message}`);
  estado('erro', e.message);
  process.exitCode = 1;
  setTimeout(() => process.exit(1), 1000);
});

estado('ocioso');
for (const sinal of ['SIGINT', 'SIGTERM']) {
  process.on(sinal, () => {
    log.info(`transcritor encerrado (${sinal})`);
    estado('parado');
    parar();
    clearInterval(limpeza);
    process.exit(0);
  });
}
