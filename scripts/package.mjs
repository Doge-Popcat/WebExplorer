/** Package dist/ into a load-unpacked-friendly zip for Edge. */
import JSZip from 'jszip';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const releaseDir = path.join(root, 'release');
const zipPath = path.join(releaseDir, `folio-desk-${pkg.version}.zip`);
fs.mkdirSync(releaseDir, { recursive: true });

const zip = new JSZip();
function addDirectory(directory, prefix) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const absolute = path.join(directory, entry.name);
    const relative = path.posix.join(prefix, entry.name);
    if (entry.isDirectory()) addDirectory(absolute, relative);
    else if (entry.isFile()) zip.file(relative, fs.readFileSync(absolute));
  }
}
addDirectory(dist, 'folio-desk');
// The extension zip also carries the optional companion runtime (not loaded by
// Edge) and the project README, so one download is enough for both pieces.
for (const name of ['folio-companion.exe', 'config.json', 'kernel_worker.py', 'README.md']) {
  const source = path.join(root, 'companion', name);
  if (!fs.existsSync(source)) {
    if (name === 'folio-companion.exe') {
      console.warn('Companion executable missing; packaging extension only:', source);
      continue;
    }
    throw new Error(`Missing companion file: ${source}`);
  }
  zip.file(`companion/${name}`, fs.readFileSync(source));
}
zip.file('README.md', fs.readFileSync(path.join(root, 'README.md')));
const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 9 } });
fs.writeFileSync(zipPath, buffer);
const sha = crypto.createHash('sha256').update(buffer).digest('hex');
fs.writeFileSync(`${zipPath}.sha256`, `${sha}  ${path.basename(zipPath)}\n`);
console.log(`Packaged ${zipPath} (${(buffer.length / 1024 / 1024).toFixed(2)} MB) sha256=${sha}`);
