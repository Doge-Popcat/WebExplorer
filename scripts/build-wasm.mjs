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
const tmpDir = path.join(root, '.tmp');
mkdirSync(tmpDir, { recursive: true });

// If the sandbox/toolchain was set up inside this repo, prefer it. On a normal
// developer machine without .toolchain, the global rustup/cargo is used.
const localToolchain = path.join(root, '.toolchain');
const localRustup = path.join(localToolchain, 'rustup');
const localCargo = path.join(localToolchain, 'cargo');
const localRustBin = path.join(localRustup, 'toolchains', 'stable-x86_64-pc-windows-msvc', 'bin');
const baseEnv = {
  ...process.env,
  TMP: tmpDir,
  TEMP: tmpDir,
  CARGO_TARGET_DIR: targetDir,
  PATH: [path.join(localToolchain, 'bin'), localRustBin, process.env.PATH ?? ''].join(path.delimiter),
};
if (existsSync(localRustup)) baseEnv.RUSTUP_HOME = localRustup;
if (existsSync(localCargo)) baseEnv.CARGO_HOME = localCargo;

function run(command, args, options = {}) {
  console.log('>', command, args.join(' '));
  const result = spawnSync(command, args, {
    cwd: options.cwd ?? root,
    stdio: 'inherit',
    env: { ...baseEnv, ...(options.env ?? {}) },
  });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

const cargo = process.platform === 'win32' ? 'cargo.exe' : 'cargo';
const bindgen = process.platform === 'win32' ? 'wasm-bindgen.exe' : 'wasm-bindgen';

run(cargo, ['test', '--quiet'], { cwd: crate });
run(cargo, ['build', '--release', '--target', 'wasm32-unknown-unknown'], { cwd: crate });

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
run(bindgen, ['--target', 'web', '--out-dir', outDir, '--out-name', 'folio_md_engine', wasmFile]);
console.log('Markdown engine built in', outDir);
