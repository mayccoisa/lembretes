#!/usr/bin/env node
/*
 * Mede a paleta de src/theme/tokens.css nos dois temas.
 * Para cada fita: croma OKLCH do fundo, contraste do texto primario e do "no" sobre o fundo,
 * contraste da fita viva sobre o fundo e do fundo contra o canvas. Mais branco sobre brand.
 * Uso: node scripts/medir-paleta.mjs
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const css = readFileSync(join(raiz, "src/theme/tokens.css"), "utf8");

function bloco(seletor) {
  const i = css.indexOf(`${seletor} {`);
  const fim = css.indexOf("\n}", i);
  const vars = {};
  for (const m of css.slice(i, fim).matchAll(/(--[\w-]+):\s*([^;]+);/g)) vars[m[1]] = m[2].trim();
  return vars;
}

const claro = bloco(":root");
const escuro = { ...claro, ...bloco(".dark") };

function resolver(vars, valor) {
  let v = valor;
  for (let n = 0; n < 5; n++) {
    const m = /^var\((--[\w-]+)\)$/.exec(v);
    if (!m) break;
    v = vars[m[1]];
  }
  return v;
}

function hexParaRgb(hex) {
  const h = hex.replace("#", "");
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
}
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
function luminancia(hex) {
  const [r, g, b] = hexParaRgb(hex).map(lin);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contraste(a, b) {
  const [l1, l2] = [luminancia(a), luminancia(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}
function oklch(hex) {
  const [r, g, b] = hexParaRgb(hex).map(lin);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { L, C: Math.hypot(A, B) };
}

const fitas = ["carmim", "ambar", "salvia", "ceu", "lavanda", "pessego"];
const f2 = (n) => n.toFixed(2).replace(".", ",");
const f3 = (n) => n.toFixed(3).replace(".", ",");

for (const [nome, vars] of [["CLARO", claro], ["ESCURO", escuro]]) {
  const r = (k) => resolver(vars, vars[k]);
  const canvas = r("--bg-canvas");
  const texto = r("--text-primary");
  console.log(`\n${nome}  canvas ${canvas}  texto ${texto}`);
  console.log("fita     | bg      | L     | C     | bg x canvas | texto x bg | no x bg | viva x bg");
  for (const f of fitas) {
    const bg = r(`--fita-${f}-bg`);
    const { L, C } = oklch(bg);
    console.log(
      `${f.padEnd(8)} | ${bg} | ${f3(L)} | ${f3(C)} | ${f2(contraste(bg, canvas)).padStart(11)} | ${f2(contraste(texto, bg)).padStart(10)} | ${f2(contraste(r(`--fita-${f}-no`), bg)).padStart(7)} | ${f2(contraste(r(`--fita-${f}-viva`), bg)).padStart(9)}`,
    );
  }
  const brand = r("--brand-primary");
  console.log(`branco x brand (${brand}): ${f2(contraste("#ffffff", brand))}`);
  console.log(`branco x brand hover (${r("--brand-hover")}): ${f2(contraste("#ffffff", r("--brand-hover")))}`);
  for (const k of ["--text-secondary", "--text-muted"]) {
    console.log(`${k} x panel: ${f2(contraste(r(k), r("--bg-panel")))}  x canvas: ${f2(contraste(r(k), canvas))}`);
  }
}
