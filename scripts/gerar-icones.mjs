#!/usr/bin/env node
/**
 * Gera os ícones oficiais do Lembretes a partir da logo A (supersampling 4x4):
 * ladrilho laranja arredondado com o laço branco cheio. Até 20px as perninhas saem (variante simplificada).
 * Saídas: icon.ico (16/24/32/48/64/256), icon.png, 32x32, 128x128, 128x128@2x, tray-icon.png/.rgba,
 * favicon.png e os ícones da PWA. Este script fica fora das pastas vigiadas pela régua visual.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as zlib from 'node:zlib';

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(tipo, dados) {
  const tipoBuf = Buffer.from(tipo, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(dados.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([tipoBuf, dados])), 0);
  return Buffer.concat([lenBuf, tipoBuf, dados, crcBuf]);
}


/** Laranja da marca (--color-accent-600, #ea580c). */
const LARANJA = [0xea, 0x58, 0x0c];
const BRANCO = [0xff, 0xff, 0xff];

function cubica(p0, p1, p2, p3, passos, saida) {
  for (let i = 1; i <= passos; i++) {
    const t = i / passos;
    const m = 1 - t;
    saida.push([
      m * m * m * p0[0] + 3 * m * m * t * p1[0] + 3 * m * t * t * p2[0] + t * t * t * p3[0],
      m * m * m * p0[1] + 3 * m * m * t * p1[1] + 3 * m * t * t * p2[1] + t * t * t * p3[1],
    ]);
  }
}

// Laço esquerdo: M30 31c-5-9-18-11-18-1s13 10 18 4z, em coordenadas absolutas do viewBox 64.
const lacoEsquerdo = [[30, 31]];
cubica([30, 31], [25, 22], [12, 20], [12, 30], 48, lacoEsquerdo);
cubica([12, 30], [12, 40], [25, 40], [30, 34], 48, lacoEsquerdo);
const lacoDireito = lacoEsquerdo.map(([x, y]) => [64 - x, y]);

function dentroPoligono(px, py, pol) {
  let dentro = false;
  for (let i = 0, j = pol.length - 1; i < pol.length; j = i++) {
    const [xi, yi] = pol[i];
    const [xj, yj] = pol[j];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) dentro = !dentro;
  }
  return dentro;
}

function dentroRetArredondado(px, py, x, y, w, h, r) {
  if (px < x || py < y || px > x + w || py > y + h) return false;
  const cx = Math.min(Math.max(px, x + r), x + w - r);
  const cy = Math.min(Math.max(py, y + r), y + h - r);
  return (px - cx) ** 2 + (py - cy) ** 2 <= r * r;
}

function distSegmento(px, py, ax, ay, bx, by) {
  const vx = bx - ax;
  const vy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / (vx * vx + vy * vy)));
  return Math.hypot(px - (ax + t * vx), py - (ay + t * vy));
}

/** Cor da logo no ponto (u, v) do viewBox 64, ou null fora do ladrilho. */
function corNoPonto(uTela, vTela, simplificada, escala = 1) {
  if (!dentroRetArredondado(uTela, vTela, 0, 0, 64, 64, 18)) return null;
  // No ícone pequeno o laço cresce em volta do próprio centro, para não virar mancha na barra de tarefas.
  const centroV = simplificada ? 31 : 34;
  const u = 32 + (uTela - 32) / escala;
  const v = centroV + (vTela - centroV) / escala;
  // Nó: contorno de 2,5 na cor do ladrilho em volta do retângulo branco.
  if (dentroRetArredondado(u, v, 27.5 + 1.25, 27 + 1.25, 9 - 2.5, 10 - 2.5, 4 - 1.25)) return BRANCO;
  if (dentroRetArredondado(u, v, 27.5 - 1.25, 27 - 1.25, 9 + 2.5, 10 + 2.5, 4 + 1.25)) return LARANJA;
  if (dentroPoligono(u, v, lacoEsquerdo) || dentroPoligono(u, v, lacoDireito)) return BRANCO;
  if (!simplificada && (distSegmento(u, v, 29.5, 36, 23.5, 48) <= 2.25 || distSegmento(u, v, 34.5, 36, 40.5, 48) <= 2.25)) {
    return BRANCO;
  }
  return LARANJA;
}

function renderizarPng(tamanho, simplificada = tamanho <= 20) {
  const escala = tamanho <= 20 ? 1.2 : tamanho <= 32 ? 1.1 : 1;
  const dados = Buffer.alloc((tamanho * 4 + 1) * tamanho);
  const n = 4;
  for (let y = 0; y < tamanho; y++) {
    const linha = y * (tamanho * 4 + 1);
    dados[linha] = 0;
    for (let x = 0; x < tamanho; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let cobertas = 0;
      for (let sy = 0; sy < n; sy++) {
        for (let sx = 0; sx < n; sx++) {
          const u = ((x + (sx + 0.5) / n) / tamanho) * 64;
          const v = ((y + (sy + 0.5) / n) / tamanho) * 64;
          const cor = corNoPonto(u, v, simplificada, escala);
          if (!cor) continue;
          r += cor[0];
          g += cor[1];
          b += cor[2];
          cobertas++;
        }
      }
      const p = linha + 1 + x * 4;
      if (cobertas > 0) {
        dados[p] = Math.round(r / cobertas);
        dados[p + 1] = Math.round(g / cobertas);
        dados[p + 2] = Math.round(b / cobertas);
        dados[p + 3] = Math.round((cobertas / (n * n)) * 255);
      }
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(tamanho, 0);
  ihdr.writeUInt32BE(tamanho, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return {
    png: Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      pngChunk('IHDR', ihdr),
      pngChunk('IDAT', zlib.deflateSync(dados)),
      pngChunk('IEND', Buffer.alloc(0)),
    ]),
    dadosFiltro: dados,
  };
}

/** ICO com várias imagens PNG embutidas (Windows Vista em diante). */
function criarIco(imagens) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(imagens.length, 4);
  let offset = 6 + 16 * imagens.length;
  const dirs = imagens.map(({ tamanho, png }) => {
    const dir = Buffer.alloc(16);
    dir[0] = tamanho >= 256 ? 0 : tamanho;
    dir[1] = tamanho >= 256 ? 0 : tamanho;
    dir.writeUInt16LE(1, 4);
    dir.writeUInt16LE(32, 6);
    dir.writeUInt32LE(png.length, 8);
    dir.writeUInt32LE(offset, 12);
    offset += png.length;
    return dir;
  });
  return Buffer.concat([header, ...dirs, ...imagens.map((i) => i.png)]);
}

const iconsDir = path.join(process.cwd(), 'src-tauri', 'icons');
const publicDir = path.join(process.cwd(), 'public');
const pwaDir = path.join(publicDir, 'pwa');
fs.mkdirSync(iconsDir, { recursive: true });
fs.mkdirSync(pwaDir, { recursive: true });

const png128 = renderizarPng(128).png;
const png256 = renderizarPng(256).png;
// Bandeja: variante simplificada com ladrilho, 32px.
const trayRes = renderizarPng(32, true);
const rgbaPuro = Buffer.alloc(32 * 32 * 4);
for (let y = 0; y < 32; y++) {
  trayRes.dadosFiltro.copy(rgbaPuro, y * 32 * 4, y * (32 * 4 + 1) + 1, (y + 1) * (32 * 4 + 1));
}

fs.writeFileSync(path.join(iconsDir, '32x32.png'), renderizarPng(32).png);
fs.writeFileSync(path.join(iconsDir, '128x128.png'), png128);
fs.writeFileSync(path.join(iconsDir, '128x128@2x.png'), png256);
fs.writeFileSync(path.join(iconsDir, 'icon.png'), png256);
fs.writeFileSync(path.join(iconsDir, 'tray-icon.png'), trayRes.png);
fs.writeFileSync(path.join(iconsDir, 'tray-icon.rgba'), rgbaPuro);
fs.writeFileSync(
  path.join(iconsDir, 'icon.ico'),
  criarIco([16, 24, 32, 48, 64, 256].map((tamanho) => ({ tamanho, png: renderizarPng(tamanho).png })))
);
fs.writeFileSync(path.join(publicDir, 'favicon.png'), png128);
fs.writeFileSync(path.join(pwaDir, 'icon-192.png'), renderizarPng(192).png);
fs.writeFileSync(path.join(pwaDir, 'icon-512.png'), renderizarPng(512).png);
console.log('Ícones da logo A gerados.');
