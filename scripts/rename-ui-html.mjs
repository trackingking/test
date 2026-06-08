import { existsSync, renameSync, unlinkSync } from 'node:fs';
import { resolve } from 'node:path';

const distDir = resolve(process.cwd(), 'dist');
const source = resolve(distDir, 'index.html');
const target = resolve(distDir, 'ui.html');

if (!existsSync(source)) {
  throw new Error('Expected Vite to emit dist/index.html, but it was not found.');
}

if (existsSync(target)) {
  unlinkSync(target);
}

renameSync(source, target);
