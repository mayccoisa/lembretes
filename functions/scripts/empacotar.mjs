/**
 * Empacota a função com esbuild: o código de functions/src junto com mcp/ e src/contracts/
 * (plano, seção 3.1), sem workspace npm novo. firebase-admin e firebase-functions ficam de fora
 * (o Cloud Functions instala pelo package.json). O contrato que mcp/ferramentas.ts lê com
 * readFileSync (guia-agente.md e ferramentas.json, ao lado do módulo em ./contrato/) vai copiado
 * para lib/contrato/, que é onde o import.meta.url do pacote aponta.
 */
import { build } from 'esbuild';
import { copyFileSync, mkdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const raiz = fileURLToPath(new URL('..', import.meta.url));
const projeto = fileURLToPath(new URL('../..', import.meta.url));
rmSync(`${raiz}lib`, { recursive: true, force: true });

await build({
  entryPoints: { index: `${raiz}src/index.ts`, servidorConta: `${raiz}src/servidorConta.ts` },
  outdir: `${raiz}lib`,
  bundle: true,
  splitting: true,
  format: 'esm',
  platform: 'node',
  target: 'node22',
  sourcemap: true,
  external: ['firebase-admin', 'firebase-admin/*', 'firebase-functions', 'firebase-functions/*'],
  // Pacotes CommonJS dentro do ESM pedem require: o banner devolve um require de verdade.
  banner: { js: "import { createRequire as __criarRequire } from 'node:module'; const require = __criarRequire(import.meta.url);" },
  logLevel: 'warning',
});

mkdirSync(`${raiz}lib/contrato`, { recursive: true });
for (const arquivo of ['guia-agente.md', 'ferramentas.json']) {
  copyFileSync(`${projeto}mcp/contrato/${arquivo}`, `${raiz}lib/contrato/${arquivo}`);
}
console.log('functions/lib empacotado com o contrato em lib/contrato/.');
