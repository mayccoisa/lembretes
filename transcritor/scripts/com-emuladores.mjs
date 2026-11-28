// Sobe auth, firestore e storage em portas próprias (19099, 18080, 19199), isoladas do
// emulador do app, com as regras da raiz do repositório, e roda o comando dentro deles.
// Uso: node scripts/com-emuladores.mjs "node ../scripts/verificar-regras-transcricao.mjs"
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const raiz = resolve(import.meta.dirname, '..', '..');
const comando = process.argv.slice(2).join(' ');
if (!comando) throw new Error('Informe o comando a rodar dentro dos emuladores.');
const pasta = mkdtempSync(join(tmpdir(), 'lembretes-emuladores-'));
copyFileSync(join(raiz, 'firestore.rules'), join(pasta, 'firestore.rules'));
copyFileSync(join(raiz, 'storage.rules'), join(pasta, 'storage.rules'));
writeFileSync(join(pasta, 'firebase.json'), JSON.stringify({
  firestore: { rules: 'firestore.rules' },
  storage: { rules: 'storage.rules' },
  emulators: {
    auth: { port: 19099 },
    firestore: { port: 18080, websocketPort: 19150 },
    storage: { port: 19199 },
    hub: { port: 14400 },
    logging: { port: 14500 },
    ui: { enabled: false },
  },
}));
const resultado = spawnSync(`firebase emulators:exec --config "${join(pasta, 'firebase.json')}" --project demo-lembretes "${comando.replaceAll('"', '\\"')}"`, {
  stdio: 'inherit', shell: true, cwd: process.cwd(),
});
rmSync(pasta, { recursive: true, force: true });
process.exit(resultado.status ?? 1);
