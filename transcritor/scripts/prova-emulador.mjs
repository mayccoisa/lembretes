// Prova ponta a ponta no emulador: conta logada no plano gratuito sobe um áudio e cria a entrada, o transcritor
// (processo real, src/index.mjs) transcreve na GPU e o texto volta com status pronta e o áudio apagado.
// Também prova que a pronta gasta 1 da cota do mês e a recusa de um áudio de 130 s que declarou menos não gasta.
// Uso: npm run prova -- (com TRANSCRITOR_AUDIO_PROVA apontando para um .webm de fala em pt-BR)
import { spawn, execFileSync } from 'node:child_process';
import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { novaConta, criarEntrada, subirAudio, mesAtual } from '../../scripts/verificar-regras-transcricao.mjs';
import { lerConfiguracao } from '../src/configuracao.mjs';

const audio = process.env.TRANSCRITOR_AUDIO_PROVA;
if (!audio) throw new Error('Defina TRANSCRITOR_AUDIO_PROVA com o caminho de um .webm de fala.');
const { ffmpeg } = lerConfiguracao();
const banco = `http://${process.env.FIRESTORE_EMULATOR_HOST}/v1/projects/demo-lembretes/databases/(default)/documents`;
const storage = `http://${process.env.FIREBASE_STORAGE_EMULATOR_HOST}/v0/b/demo-lembretes.appspot.com/o`;

const conta = await novaConta('prova', { verificada: false });

async function enfileirar(id, bytes, duracaoDeclarada) {
  const caminho = `transcricoes/${conta.uid}/${id}.webm`;
  const subida = await subirAudio(conta, caminho, bytes, 'audio/webm');
  if (subida.status !== 200) throw new Error(`upload ${id}: ${subida.status} ${await subida.text()}`);
  const criada = await criarEntrada(conta, id, { duracaoDeclarada: { doubleValue: duracaoDeclarada } });
  if (criada.status !== 200) throw new Error(`entrada ${id}: ${criada.status} ${await criada.text()}`);
  return caminho;
}

async function esperarFim(id, limiteMs = 180_000) {
  const inicio = Date.now();
  while (Date.now() - inicio < limiteMs) {
    const r = await fetch(`${banco}/transcricoes/${id}`, { headers: { Authorization: `Bearer ${conta.idToken}` } });
    const f = (await r.json()).fields ?? {};
    const status = f.status?.stringValue;
    if (status === 'pronta' || status === 'erro') return { status, f, ms: Date.now() - inicio };
    await new Promise((ok) => setTimeout(ok, 250));
  }
  throw new Error(`entrada ${id} não terminou em ${limiteMs} ms`);
}

async function usadasNoMes() {
  const r = await fetch(`${banco}/usoVoz/${conta.uid}`, { headers: { Authorization: `Bearer ${conta.idToken}` } });
  if (r.status === 404) return 0;
  const f = (await r.json()).fields?.meses?.mapValue?.fields?.[mesAtual()];
  return Number(f?.integerValue ?? 0);
}

const audioExiste = async (caminho) => (await fetch(`${storage}/${encodeURIComponent(caminho)}`, {
  headers: { Authorization: `Firebase ${conta.idToken}` },
})).status !== 404;

const transcritor = spawn(process.execPath, [resolve(import.meta.dirname, '..', 'src', 'index.mjs')], {
  env: { ...process.env, TRANSCRITOR_ECO: '1' }, stdio: ['ignore', 'inherit', 'inherit'],
});
try {
  const caminho = await enfileirar('prova-fala', readFileSync(audio), 9.1);
  const fala = await esperarFim('prova-fala');
  console.log(`\nSTATUS ${fala.status} em ${fala.ms} ms do enfileiramento ao fim`);
  console.log(`TEXTO ${fala.f.texto?.stringValue ?? fala.f.erro?.stringValue}`);
  console.log(`WHISPER ${fala.f.tempoTranscricaoMs?.integerValue} ms para ${Number(fala.f.duracaoReal?.doubleValue).toFixed(1)} s de áudio`);
  console.log(`ÁUDIO NO STORAGE depois: ${(await audioExiste(caminho)) ? 'ainda existe' : 'apagado'}`);
  const usadasDepoisDaFala = await usadasNoMes();
  console.log(`COTA ${mesAtual()}: ${usadasDepoisDaFala} de 10 depois da pronta`);

  const pasta = mkdtempSync(join(tmpdir(), 'prova-longo-'));
  const longo = join(pasta, 'longo.webm');
  execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=frequency=220:duration=130', '-c:a', 'libopus', '-b:a', '12k', longo]);
  const caminhoLongo = await enfileirar('prova-longo', readFileSync(longo), 100);
  const recusa = await esperarFim('prova-longo');
  console.log(`\nLONGO ${recusa.status}: ${recusa.f.erro?.stringValue}`);
  console.log(`ÁUDIO LONGO depois: ${(await audioExiste(caminhoLongo)) ? 'ainda existe' : 'apagado'}`);
  const usadasNoFim = await usadasNoMes();
  console.log(`COTA ${mesAtual()}: ${usadasNoFim} de 10 depois da recusa`);
  if (fala.status !== 'pronta' || recusa.status !== 'erro' || usadasDepoisDaFala !== 1 || usadasNoFim !== 1) process.exitCode = 1;
} finally {
  transcritor.kill();
}
