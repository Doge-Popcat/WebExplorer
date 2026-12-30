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
const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 9 } });
fs.writeFileSync(zipPath, buffer);
const sha = crypto.createHash('sha256').update(buffer).digest('hex');
fs.writeFileSync(`${zipPath}.sha256`, `${sha}  ${path.basename(zipPath)}\n`);
console.log(`Packaged ${zipPath} (${(buffer.length / 1024 / 1024).toFixed(2)} MB) sha256=${sha}`);
