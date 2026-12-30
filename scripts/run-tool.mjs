/**
 * Run a project-local Node tool with TMP/TEMP pointing at <project>/.tmp.
 * Some Windows setups deny esbuild/rustc access to the user Temp directory;
 * keeping temporary files inside the workspace makes builds reproducible.
 *
 * Usage: node scripts/run-tool.mjs <path-under-node_modules> [...args]
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [tool, ...args] = process.argv.slice(2);
if (!tool) {
  console.error('Usage: node scripts/run-tool.mjs <path-under-node_modules> [...args]');
  process.exit(2);
}
const toolPath = path.resolve(root, 'node_modules', tool);
if (!existsSync(toolPath)) {
  console.error('Tool not found:', toolPath, '- run npm install first.');
  process.exit(2);
}
const tmp = path.join(root, '.tmp');
mkdirSync(tmp, { recursive: true });
const result = spawnSync(process.execPath, [toolPath, ...args], {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, TMP: tmp, TEMP: tmp },
});
if (result.error) {
  console.error(result.error.message);
  process.exit(1);
}
process.exit(result.status ?? 1);
