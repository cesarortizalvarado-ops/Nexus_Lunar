// Apagado limpio: Ctrl+C (SIGINT) cierra el servidor y la base sin errores.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

test('Ctrl+C cierra Nexus sin error y sin dejar la base a medias', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-apagado-'));
  const child = spawn(process.execPath, ['src/index.js'], {
    env: { ...process.env, NEXUS_LUNAR_DATA_DIR: path.join(dir, 'data'), NEXUS_LUNAR_BACKUP_DIR: path.join(dir, 'b'), NEXUS_LUNAR_PORT: '4396', NEXUS_LUNAR_SIN_RED: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { out += d; });
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`No arrancó: ${out}`)), 15000);
    child.stdout.on('data', () => { if (out.includes('activo en')) { clearTimeout(t); resolve(); } });
  });
  child.kill('SIGINT');
  const code = await new Promise((resolve) => child.on('exit', resolve));
  try {
    assert.equal(code, 0, out);
    assert.ok(!/ReferenceError/.test(out), out);
    assert.equal(fs.existsSync(path.join(dir, 'data', 'db', 'nexus-lunar.sqlite-wal')), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
