#!/usr/bin/env node
// Paso 13 (T-1, T-4): corre una o más semanas de prueba con reloj ficticio y
// escribe un informe con cada comprobación del guion (✅, ❌ o "falta construir").
// Uso: npm run simular:semana -- 1        (o 1,2 para las dos seguidas)
// Siempre trabaja en una carpeta temporal con la persona FICTICIA Demo 40.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { crearEntorno } from './simulacion/entorno.js';
import guion1 from './simulacion/guion-semana-1.js';
import guion2 from './simulacion/guion-semana-2.js';

const GUIONES = { 1: [guion1], 2: [guion1, guion2] };
const ICONOS = { ok: '✅', falla: '❌', falta: '❌ falta construir' };

export async function simular({ semanas = [1], outDir = null, fecha = new Date().toISOString().slice(0, 10) } = {}) {
  const ultima = Math.max(...semanas);
  const guiones = GUIONES[ultima];
  if (!guiones) throw new Error(`No hay guion para la semana ${ultima}.`);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-simulacion-'));
  const ctx = crearEntorno({ dataDir: dir, backupDir: path.join(dir, 'backups') });
  const resultado = [];
  try {
    for (const guion of guiones) {
      const eventos = [];
      for (const ev of guion.eventos) {
        ctx.irA(...ev.cuando);
        let error = null;
        try {
          await ev.accion(ctx);
        } catch (e) {
          error = e.message;
        }
        const comprobaciones = [];
        for (const c of ev.comprobaciones) {
          let r;
          if (error) r = { estado: 'falla', evidencia: `La acción falló: ${error}` };
          else {
            try {
              r = await c.verificar(ctx);
            } catch (e) {
              r = { estado: 'falla', evidencia: `Error al comprobar: ${e.message}` };
            }
          }
          comprobaciones.push({ texto: c.texto, ...r });
        }
        eventos.push({ titulo: ev.titulo, cuando: ev.cuando.join(' '), comprobaciones });
      }
      if (semanas.includes(guion.semana)) resultado.push({ semana: guion.semana, titulo: guion.titulo, eventos });
    }
  } finally {
    ctx.cerrar();
    fs.rmSync(dir, { recursive: true, force: true });
  }
  const todas = resultado.flatMap((s) => s.eventos.flatMap((e) => e.comprobaciones));
  const resumen = {
    total: todas.length,
    ok: todas.filter((c) => c.estado === 'ok').length,
    falla: todas.filter((c) => c.estado === 'falla').length,
    falta: todas.filter((c) => c.estado === 'falta').length,
  };
  const markdown = informe(resultado, resumen, fecha);
  let archivo = null;
  if (outDir) {
    fs.mkdirSync(outDir, { recursive: true });
    archivo = path.join(outDir, `SIMULACION_SEMANA_${semanas.join('-')}_${fecha}.md`);
    fs.writeFileSync(archivo, markdown);
  }
  return { resultado, resumen, markdown, archivo };
}

function celda(t) {
  return String(t ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
}

function informe(resultado, r, fecha) {
  const out = [
    `# Informe de simulación — semana${resultado.length > 1 ? 's' : ''} ${resultado.map((s) => s.semana).join(' y ')}`,
    '',
    `Generado el ${fecha} por \`npm run simular:semana\` con la persona **ficticia** Demo 40 en una carpeta temporal y un reloj ficticio. Sin Ollama: las frases se convierten en las mismas herramientas que pediría el asistente.`,
    '',
    `**Resultado:** ${r.ok} de ${r.total} comprobaciones ✅ · ${r.falla} ❌ · ${r.falta} ❌ falta construir.`,
    '',
  ];
  for (const s of resultado) {
    out.push(`## ${s.titulo}`, '');
    for (const e of s.eventos) {
      out.push(`### ${e.titulo}`, '', '| | Comprobación | Evidencia |', '|---|---|---|');
      for (const c of e.comprobaciones) out.push(`| ${ICONOS[c.estado]} | ${celda(c.texto)} | ${celda(c.evidencia)} |`);
      out.push('');
    }
  }
  return `${out.join('\n')}\n`;
}

// Uso desde la terminal
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = process.argv[2] ?? '1';
  const semanas = arg.split(',').map(Number).filter((n) => n > 0);
  const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const { resumen, archivo } = await simular({ semanas, outDir: path.join(raiz, 'docs', 'conocimiento', 'informes') });
  console.log(`Simulación terminada: ${resumen.ok}/${resumen.total} ✅, ${resumen.falla} ❌, ${resumen.falta} por construir.`);
  console.log(`Informe: ${archivo}`);
}
