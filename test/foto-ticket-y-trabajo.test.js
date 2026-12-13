// Foto de ticket por la carpeta compartida y tipo de trabajo predeterminado. Datos ficticios.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createNexusCore } from '../src/core/nexus-core.js';
import { seedDemo40Database } from '../scripts/seed-demo-40.js';

const hoy = '2026-11-24';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

test('gasto con foto: se conserva, queda enlazada al gasto y no sale de la bóveda', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-foto-'));
  const dataDir = path.join(root, 'data');
  const ap = path.join(root, 'AsistentePersonal');
  fs.mkdirSync(ap, { recursive: true });
  await seedDemo40Database({ dataDir, backupDir: path.join(root, 'b') });
  const core = createNexusCore({ dataDir, backupDir: path.join(root, 'b'), timezone: 'America/Mexico_City', nowFn: () => new Date('2026-11-24T20:00:00Z') });
  try {
    core.bridgeService.setFolder(ap);
    const capturas = path.join(ap, 'AGemini', 'capturas');
    fs.mkdirSync(capturas, { recursive: true });
    fs.writeFileSync(path.join(capturas, 'ticket-ficticio.png'), PNG);
    const cuenta = core.financialAccountService.listAccounts({ status: 'ACTIVE' })[0];
    fs.writeFileSync(path.join(capturas, 'a.json'), JSON.stringify({
      formato: 'nexus-puente/2', origen: 'gemini', enviado_en: '2026-11-24T13:30:00-06:00',
      eventos: [
        { event_id: 'f-1', tipo: 'gasto', datos: { fecha: hoy, total: 77, comercio: 'Tienda ficticia', cuenta: cuenta.name, foto: 'ticket-ficticio.png' } },
        { event_id: 'f-2', tipo: 'gasto', datos: { fecha: hoy, total: 12, cuenta: cuenta.name, foto: '../../fuera.png' } },
      ],
    }));
    const { informe } = core.bridgeService.processInbox();
    const resultados = JSON.stringify(informe);
    assert.match(resultados, /guardada/);
    assert.match(resultados, /no se guardó/);
    assert.ok(!fs.existsSync(path.join(capturas, 'ticket-ficticio.png')), 'la foto pasa a procesados');

    assert.deepEqual(core.storageHealthService.inspectStoredFilesIntegrity().orphan_files, [], 'la foto no cuenta como archivo suelto');
    const [ticket] = core.ecosystemHubService.listReceipts();
    assert.equal(ticket.total, 77);
    assert.equal(ticket.linkedToFinance, true);
    const file = core.ecosystemHubService.receiptFile(ticket.id);
    assert.deepEqual(fs.readFileSync(file), PNG);
    assert.ok(file.startsWith(path.join(dataDir)), 'vive dentro de los datos de Nexus');
    assert.equal(core.ecosystemHubService.receiptFile('../../etc/passwd'), null);
  } finally {
    core.shutdown();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('tipo de trabajo predeterminado: opcional y con lista cerrada', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-trabajo-'));
  await seedDemo40Database({ dataDir: path.join(root, 'data'), backupDir: path.join(root, 'b') });
  const core = createNexusCore({ dataDir: path.join(root, 'data'), backupDir: path.join(root, 'b') });
  try {
    assert.equal(core.workDefaultService.get().tipo, null);
    assert.equal(core.workDefaultService.set('app').tipo, 'app');
    assert.equal(core.workDefaultService.get().tipo, 'app');
    assert.throws(() => core.workDefaultService.set('astronauta'), /debe ser uno de/);
    assert.equal(core.workDefaultService.set(null).tipo, null);
  } finally {
    core.shutdown();
    fs.rmSync(root, { recursive: true, force: true });
  }
});
