/**
 * Build the Rust Markdown engine for WebAssembly.
 *
 * Uses RUSTUP_HOME/CARGO_HOME from the environment. In the development sandbox
 * we pass workspace-local toolchain directories; normal Rust installs work too.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const crate = path.join(root, 'wasm', 'md-engine');
const outDir = path.join(root, 'src', 'generated', 'md-engine');
const targetDir = process.env.CARGO_TARGET_DIR || path.join(root, '.cargo-target');

function run(command, args, options = {}) {
  console.log('>', command, args.join(' '));
  const result = spawnSync(command, args, {
    cwd: options.cwd ?? root,
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: { ...process.env, ...(options.env ?? {}) },
  });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

const rustEnv = {
  CARGO_TARGET_DIR: targetDir,
};

run('cargo', ['test', '--quiet'], { cwd: crate, env: rustEnv });
run('cargo', ['build', '--release', '--target', 'wasm32-unknown-unknown'], { cwd: crate, env: rustEnv });

const wasmFile = path.join(targetDir, 'wasm32-unknown-unknown', 'release', 'folio_md_engine.wasm');
if (!existsSync(wasmFile)) {
  console.error('WASM artifact not found:', wasmFile);
  process.exit(1);
}

mkdirSync(outDir, { recursive: true });
for (const file of ['folio_md_engine.js', 'folio_md_engine_bg.wasm', 'folio_md_engine.d.ts']) {
  try {
    rmSync(path.join(outDir, file), { force: true });
  } catch {
    // ignore
  }
}
run('wasm-bindgen', ['--target', 'web', '--out-dir', outDir, '--out-name', 'folio_md_engine', wasmFile]);
console.log('Markdown engine built in', outDir);
