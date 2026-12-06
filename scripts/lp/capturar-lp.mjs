// Captura os prints da LP do Lembretes pelo Chromium headless via CDP (sem Playwright).
// Uso: suba a config lembretes-captura-local (porta 1423) e rode node scripts/lp/capturar-lp.mjs <pasta de saida>.
// Gera mural.png e compositor.png em 2x; converta para webp e troque o nome em site/capturas para furar o cache.
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHROME = process.env.LOCALAPPDATA + '\\ms-playwright\\chromium-1248\\chrome-win64\\chrome.exe';
const SAIDA = process.argv[2];
const SEMEAR = readFileSync(new URL('./semear-lp.js', import.meta.url), 'utf8');
const URL_APP = 'http://localhost:1423/';
const PORTA = 9333;

const perfil = mkdtempSync(join(tmpdir(), 'lp-chrome-'));
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORTA}`, `--user-data-dir=${perfil}`,
  '--no-first-run', '--hide-scrollbars', '--lang=pt-BR', 'about:blank'], { stdio: 'ignore' });
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

let alvo;
for (let i = 0; i < 50 && !alvo; i++) {
  await esperar(200);
  try { alvo = (await (await fetch(`http://127.0.0.1:${PORTA}/json`)).json()).find((t) => t.type === 'page'); } catch {}
}
const ws = new WebSocket(alvo.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let seq = 0; const pend = new Map();
ws.addEventListener('message', (ev) => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } });
const cdp = (method, params = {}) => new Promise((r, j) => { const id = ++seq; pend.set(id, (m) => m.error ? j(new Error(method + ': ' + m.error.message)) : r(m.result)); ws.send(JSON.stringify({ id, method, params })); });
const avaliar = async (expr) => (await cdp('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result.value;
const tamanho = (w, h, dpr = 2) => cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dpr, mobile: false });
const abrir = async (url) => { await cdp('Page.navigate', { url }); await esperar(2500); };
const clicar = (sel) => avaliar(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return 'faltou ' + ${JSON.stringify(sel)}; e.click(); return 'ok'; })()`);
const focar = (sel) => avaliar(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return 'faltou'; e.focus(); return 'ok'; })()`);
const digitar = (texto) => cdp('Input.insertText', { text: texto });
const tecla = async (key, code, kc) => { for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode: kc, ...(type === 'keyDown' && key === 'Enter' ? { text: '\r' } : {}) }); };
const foto = async (nome, clip) => {
  const r = await cdp('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: 1 } } : {}) });
  writeFileSync(join(SAIDA, nome), Buffer.from(r.data, 'base64'));
  console.log('salvo', nome);
};
const retangulo = (sel, folga = 0) => avaliar(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: r.x - ${folga}, y: r.y - ${folga}, width: r.width + ${folga * 2}, height: r.height + ${folga * 2} }; })()`);

try {
  await cdp('Page.enable'); await cdp('Runtime.enable');
  await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }, { name: 'prefers-reduced-motion', value: 'reduce' }] });
  await tamanho(1264, 780);
  await abrir(URL_APP);
  console.log(await avaliar(SEMEAR));
  await avaliar(`localStorage.setItem('lembretes:novidades-vistas', '0.11.1')`);
  await abrir(URL_APP);
  await foto('mural.png');

  // Compositor com checklist
  await tamanho(1264, 780);
  console.log('lista', await clicar('button[aria-label="Nova lista de itens"]'));
  await esperar(400);
  console.log('titulo', await focar('input[placeholder="Título (opcional)"]'));
  await digitar('Viagem de sábado');
  console.log('item', await focar('input[placeholder="Item da lista..."]'));
  await digitar('Reservar a pousada'); await tecla('Enter', 'Enter', 13); await esperar(150);
  await digitar('Separar a câmera'); await tecla('Enter', 'Enter', 13); await esperar(150);
  await digitar('Abastecer o carro');
  await esperar(500);
  const forma = await avaliar(`(() => { const i = document.querySelector('input[placeholder="Título (opcional)"]'); let e = i; while (e && !(e.className || '').toString().includes('max-w-2xl')) e = e.parentElement; const r = e.getBoundingClientRect(); return { x: r.x - 24, y: r.y - 20, width: r.width + 48, height: r.height + 44 }; })()`);
  await foto('compositor.png', forma);

  // Entrada nova (sem sessão: limpa o modo local)
  await tamanho(1264, 780);
} finally {
  ws.close(); chrome.kill();
}
