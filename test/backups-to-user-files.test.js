// R-1 a R-6: los respaldos son archivos del usuario. Nexus no guarda copias.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';

import { createNexusCore } from '../src/core/nexus-core.js';

const CLI = path.resolve('src/infrastructure/database-cli.js');

function tmp() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-respaldos-'));
  return { root, dataDir: path.join(root, 'data'), backupDir: path.join(root, 'backups') };
}

function cli(dirs, args) {
  return spawnSync(process.execPath, [CLI, ...args], {
    env: { ...process.env, NEXUS_LUNAR_DATA_DIR: dirs.dataDir, NEXUS_LUNAR_BACKUP_DIR: dirs.backupDir, NEXUS_LUNAR_TIMEZONE: 'America/Mexico_City' },
    encoding: 'utf8',
  });
}

test('R-1: abrir Nexus no crea respaldos ni carpeta de respaldos', () => {
  const dirs = tmp();
  try {
    const core = createNexusCore({ dataDir: dirs.dataDir, backupDir: dirs.backupDir });
    core.shutdown();
    const again = createNexusCore({ dataDir: dirs.dataDir, backupDir: dirs.backupDir });
    assert.equal(again.backupService.ensureDaily, undefined, 'ya no existe el respaldo diario');
    assert.equal(fs.existsSync(dirs.backupDir), false);
    assert.equal(again.backupService.lastUserBackup(), null);
    again.shutdown();
  } finally {
    fs.rmSync(dirs.root, { recursive: true, force: true });
  }
});

test('R-2/R-3 por terminal: respaldar a una carpeta elegida, verificar y restaurar', () => {
  const dirs = tmp();
  const drive = path.join(dirs.root, 'mi-drive');
  try {
    const core = createNexusCore({ dataDir: dirs.dataDir, backupDir: dirs.backupDir });
    core.executeOperation({ operation_type: 'tasks.create', payload: { title: 'Tarea ficticia antes' } });
    core.shutdown();

    const noDest = cli(dirs, ['backup']);
    assert.equal(noDest.status, 2, 'sin carpeta destino no respalda');

    const made = cli(dirs, ['backup', drive]);
    assert.equal(made.status, 0, made.stderr);
    const out = JSON.parse(made.stdout);
    assert.ok(fs.existsSync(out.guardado_en));
    assert.equal(path.dirname(out.guardado_en), drive);
    assert.equal(fs.existsSync(dirs.backupDir), false, 'no queda copia dentro de Nexus');
    const work = path.join(dirs.dataDir, 'temp', 'respaldos');
    assert.deepEqual(fs.existsSync(work) ? fs.readdirSync(work) : [], []);

    const ver = cli(dirs, ['verify', out.guardado_en]);
    assert.equal(ver.status, 0, ver.stderr);
    assert.equal(JSON.parse(ver.stdout).verification.ok, true);

    // Cambio posterior que se deshace al restaurar
    const c2 = createNexusCore({ dataDir: dirs.dataDir, backupDir: dirs.backupDir });
    c2.executeOperation({ operation_type: 'tasks.create', payload: { title: 'Tarea ficticia después' } });
    assert.equal(c2.executeOperation({ operation_type: 'tasks.list' }).result.length, 2);
    c2.shutdown();

    const noConfirm = cli(dirs, ['restore', out.guardado_en]);
    assert.notEqual(noConfirm.status, 0, 'sin --confirm-restore no restaura');

    const rest = cli(dirs, ['restore', out.guardado_en, '--confirm-restore']);
    assert.equal(rest.status, 0, rest.stderr);

    const c3 = createNexusCore({ dataDir: dirs.dataDir, backupDir: dirs.backupDir });
    const titles = c3.executeOperation({ operation_type: 'tasks.list' }).result.map((t) => t.title);
    assert.deepEqual(titles, ['Tarea ficticia antes']);
    assert.ok(c3.backupService.lastUserBackup(), 'Nexus recuerda la fecha del último respaldo');
    c3.shutdown();
    assert.equal(fs.existsSync(dirs.backupDir), false);
  } finally {
    fs.rmSync(dirs.root, { recursive: true, force: true });
  }
});

test('R-6: los respaldos antiguos dentro de Nexus se pueden llevar a otra carpeta y borrar', () => {
  const dirs = tmp();
  const usb = path.join(dirs.root, 'usb');
  try {
    const core = createNexusCore({ dataDir: dirs.dataDir, backupDir: dirs.backupDir });
    const old = core.backupService.createBackup({ reason: 'auto-daily', root: dirs.backupDir });
    core.shutdown();

    const list = cli(dirs, ['list']);
    assert.equal(list.status, 0, list.stderr);
    assert.equal(JSON.parse(list.stdout)[0].id, old.id);

    const moved = cli(dirs, ['list', '--guardar-en', usb]);
    assert.equal(moved.status, 0, moved.stderr);
    const [saved] = JSON.parse(moved.stdout).guardados;
    assert.ok(fs.existsSync(saved) && saved.endsWith('.tar.gz'));
    assert.ok(fs.existsSync(path.join(dirs.backupDir, old.id)), 'Nexus no borra por su cuenta el antiguo');

    const c2 = createNexusCore({ dataDir: dirs.dataDir, backupDir: dirs.backupDir });
    const del = c2.executeOperation({
      operation_type: 'backup.delete',
      payload: { id: old.id },
      authorization: { approved: true, authorized_by: 'dante', scope: 'backup.delete' },
    });
    assert.equal(del.success, true, JSON.stringify(del.errors));
    assert.deepEqual(c2.backupService.listBackups(), []);
    c2.shutdown();

    // El archivo llevado a la USB sigue sirviendo para restaurar
    const ver = cli(dirs, ['verify', saved]);
    assert.equal(JSON.parse(ver.stdout).verification.ok, true);
  } finally {
    fs.rmSync(dirs.root, { recursive: true, force: true });
  }
});
