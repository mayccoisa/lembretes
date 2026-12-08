#!/usr/bin/env node
/**
 * Gera o site público (lembretes.maykcoisa.com.br) em site/dist.
 * Lê site/index.html, injeta a versão e as Novidades a partir do CHANGELOG.md
 * e copia estilo.css e o favicon. Sem dependência externa.
 * Uso: node scripts/build-site.mjs
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { createHash } from 'node:crypto';

const ROOT = process.cwd();
const ORIGEM = path.join(ROOT, 'site');
const SAIDA = path.join(ORIGEM, 'dist');

/** Liga o botão "Abrir no navegador" quando o mural web existir em /app (fatia 3). */
const ABRIR_NO_NAVEGADOR = !process.argv.includes('--somente-landing');
// Mural web gerado por npm run web:build (vite --mode web, base /app/).
const MURAL_WEB = path.join(ROOT, 'dist-web');
/** Quantas versões do CHANGELOG entram em Novidades. */
const VERSOES_NA_PAGINA = 3;

function escapar(texto) {
  return texto.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Markdown inline: `código`, **negrito**, *itálico*. Escapa antes de marcar. */
function inline(texto) {
  return escapar(texto)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>');
}

export function lerChangelog(markdown) {
  const versoes = [];
  let atual = null;
  let grupo = null;
  for (const linha of markdown.split(/\r?\n/)) {
    const cabecalho = linha.match(/^##\s+\[([^\]]+)\]\s*·?\s*(\S+)?/);
    if (cabecalho) {
      atual = { versao: cabecalho[1], data: cabecalho[2] ?? '', grupos: [] };
      versoes.push(atual);
      grupo = null;
      continue;
    }
    if (!atual) continue;
    const sub = linha.match(/^###\s+(.+)/);
    if (sub) {
      grupo = { titulo: sub[1].trim(), itens: [] };
      atual.grupos.push(grupo);
      continue;
    }
    const item = linha.match(/^\s*[*-]\s+(.+)/);
    if (item && grupo) grupo.itens.push(item[1].trim());
  }
  return versoes;
}

function dataPorExtenso(iso) {
  const [a, m, d] = iso.split('-');
  return a && m && d ? `${d}/${m}/${a}` : iso;
}

function renderizar(versoes) {
  const blocos = versoes.map((v) => {
    const grupos = v.grupos
      .map((g) => `<h4>${escapar(g.titulo)}</h4>\n<ul>\n${g.itens.map((i) => `<li>${inline(i)}</li>`).join('\n')}\n</ul>`)
      .join('\n');
    const data = v.data ? ` <time datetime="${escapar(v.data)}">${escapar(dataPorExtenso(v.data))}</time>` : '';
    return `<article class="versao">\n<h3>Versão ${escapar(v.versao)}${data}</h3>\n${grupos}\n</article>`;
  });
  return `<div class="versoes">\n${blocos.join('\n')}\n</div>`;
}

function construir() {
  const changelog = fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8');
  // A seção "Não lançado" ainda não está no .exe da release, então não vai para a página.
  const versoes = lerChangelog(changelog).filter((v) => /^\d+\.\d+\.\d+$/.test(v.versao));
  if (versoes.length === 0) throw new Error('CHANGELOG.md sem nenhuma versão no formato "## [x.y.z] · AAAA-MM-DD".');

  const botaoApp = ABRIR_NO_NAVEGADOR
    ? '<a class="botao botao-secundario" href="/app/">Abrir no navegador</a>'
    : '';

  const assets = ['estilo.css', 'demonstracao.js'].map((nome) => {
    const conteudo = fs.readFileSync(path.join(ORIGEM, nome));
    const versao = createHash('sha256').update(conteudo).digest('hex').slice(0, 12);
    return { nome, conteudo, url: `/${nome}?v=${versao}` };
  });

  const html = fs
    .readFileSync(path.join(ORIGEM, 'index.html'), 'utf8')
    .replace('<!--NOVIDADES-->', renderizar(versoes.slice(0, VERSOES_NA_PAGINA)))
    .replace('<!--ABRIR_NO_NAVEGADOR-->', botaoApp);

  fs.rmSync(SAIDA, { recursive: true, force: true });
  fs.mkdirSync(SAIDA, { recursive: true });
  const htmlVersionado = assets.reduce((pagina, asset) => pagina.replace(`"/${asset.nome}"`, `"${asset.url}"`), html);
  fs.writeFileSync(path.join(SAIDA, 'index.html'), htmlVersionado);
  // Tutorial do conector de IA, servido em /conectar-ia pelo cleanUrls do Hosting.
  const tutorialIa = fs.readFileSync(path.join(ORIGEM, 'conectar-ia.html'), 'utf8');
  fs.writeFileSync(
    path.join(SAIDA, 'conectar-ia.html'),
    assets.reduce((pagina, asset) => pagina.replace(`"/${asset.nome}"`, `"${asset.url}"`), tutorialIa),
  );
  for (const { nome, conteudo } of assets) fs.writeFileSync(path.join(SAIDA, nome), conteudo);
  fs.copyFileSync(path.join(ROOT, 'public', 'favicon.png'), path.join(SAIDA, 'favicon.png'));
  fs.cpSync(path.join(ORIGEM, 'capturas'), path.join(SAIDA, 'capturas'), { recursive: true });

  if (ABRIR_NO_NAVEGADOR) {
    if (!fs.existsSync(path.join(MURAL_WEB, 'index.html'))) {
      throw new Error('dist-web/index.html não existe: rode npm run web:build antes (o site:build já faz isso).');
    }
    fs.cpSync(MURAL_WEB, path.join(SAIDA, 'app'), { recursive: true });
  }

  let total = 0;
  for (const arquivo of fs.readdirSync(SAIDA, { recursive: true })) {
    const caminho = path.join(SAIDA, String(arquivo));
    if (fs.statSync(caminho).isFile()) total += fs.statSync(caminho).size;
  }
  console.log(`site/dist pronto: versão ${versoes[0].versao}, ${Math.min(versoes.length, VERSOES_NA_PAGINA)} versões em Novidades, ${(total / 1024).toFixed(1)} KB no total.`);
}

construir();
