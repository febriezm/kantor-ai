// Jalankan Backend Worker Tahap 2 + Vite Dev Server bersamaan.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const worker = spawn(process.execPath, [path.join(root, 'server/index.mjs')], { stdio: 'inherit', cwd: root });
const vite = spawn(process.execPath, [path.join(root, 'node_modules/vite/bin/vite.js'), '--port', '5173'], { stdio: 'inherit', cwd: root });

const stop = () => {
  worker.kill();
  vite.kill();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
worker.on('exit', (code) => {
  if (code) process.exitCode = code;
});
vite.on('exit', stop);
