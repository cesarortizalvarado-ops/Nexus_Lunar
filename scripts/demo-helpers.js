// Ayudantes de las semillas ficticias (antes vivían en la semilla vieja seed-demo.js).
import path from 'node:path';

export function createRng(seed = 42) {
  let state = (Number(seed) >>> 0) || 42;
  return function next() {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function addDaysIso(dateStr, days) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

export function assertSafeDemoDir(dataDir) {
  const resolved = path.resolve(dataDir);
  const repoRoot = path.resolve(process.cwd());
  const forbidden = [
    path.join(repoRoot, 'data'),
    path.join(repoRoot, 'data', 'real'),
    path.join(repoRoot, 'data', 'db'),
  ];
  if (forbidden.includes(resolved)) {
    throw new Error(`Ruta insegura para la semilla: ${resolved}. Usa data-demo40 o un directorio temporal.`);
  }
}
