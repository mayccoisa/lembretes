#!/usr/bin/env node
/**
 * Servidor estático local para conferir site/dist (gere antes com npm run site:build).
 * Uso: node scripts/dev-site.mjs [porta]   (padrão 4180)
 */
import * as http from 'node:http';
import * as fs from 'node:fs';
import * as path from 'node:path';

const RAIZ = path.join(process.cwd(), 'site', 'dist');
const PORTA = Number(process.argv[2] ?? 4180);
const TIPOS = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp' };

http
  .createServer((req, res) => {
    const caminho = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname);
    let arquivo = path.normalize(path.join(RAIZ, caminho));
    if (!arquivo.startsWith(RAIZ)) { res.writeHead(403).end(); return; }
    if (fs.existsSync(arquivo) && fs.statSync(arquivo).isDirectory()) arquivo = path.join(arquivo, 'index.html');
    if (!fs.existsSync(arquivo) && fs.existsSync(`${arquivo}.html`)) arquivo = `${arquivo}.html`;
    if (!fs.existsSync(arquivo)) { res.writeHead(404).end('404'); return; }
    res.writeHead(200, { 'content-type': TIPOS[path.extname(arquivo)] ?? 'application/octet-stream' });
    fs.createReadStream(arquivo).pipe(res);
  })
  .listen(PORTA, () => console.log(`site em http://localhost:${PORTA}`));
