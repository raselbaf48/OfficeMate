import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const partsDir = join(root, 'apk-parts');
const distDir = join(root, 'dist');
if (!existsSync(distDir)) {
  console.error('decode-apk: dist/ missing — run after vite build');
  process.exit(1);
}
const parts = readdirSync(partsDir)
  .filter((f) => f.endsWith('.txt'))
  .sort();
const b64 = parts.map((f) => readFileSync(join(partsDir, f), 'utf8').trim()).join('');
const buf = Buffer.from(b64, 'base64');
writeFileSync(join(distDir, 'OfficeMate.apk'), buf);
console.log(`decode-apk: OfficeMate.apk written (${buf.length} bytes)`);
