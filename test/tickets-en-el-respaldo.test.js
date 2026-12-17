// La foto de un ticket viaja en el respaldo (el manual y el semanal de Drive) y vuelve al restaurar.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createNexusCore } from '../src/core/nexus-core.js';

test('la foto de un ticket va dentro del archivo de respaldo y se recupera al restaurar', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-tick-'));
  const dataDir = path.join(root, 'data');
  const core = createNexusCore({ dataDir, backupDir: path.join(root, 'b'), timezone: 'America/Mexico_City', nowFn: () => new Date('2026-12-08T18:00:00Z') });
  try {
    const contenido = 'bytes-ficticios-de-un-ticket';
    const guardado = await core.ecosystemHubService.saveReceipt({ filename: 'ticket-ficticio.png', base64Content: Buffer.from(contenido).toString('base64'), merchant: 'Tienda ficticia', total: 120, category: 'despensa' });
    const foto = (base) => path.join(base, guardado.relativePath);
    assert.equal(fs.readFileSync(foto(core.config.filesDir), 'utf8'), contenido);

    // Deshacer el gasto de un ticket no borra su foto
    const cuenta = core.executeOperation({ operation_type: 'finance.accounts.create', payload: { name: 'Efectivo ficticio', currency: 'MXN', account_type: 'CASH', spendable: true }, source: { actor_type: 'USER', source_id: 'USER_UI' } }).result;
    const conGasto = await core.ecosystemHubService.saveReceipt({ filename: 'otro-ticket.png', base64Content: Buffer.from('otro').toString('base64'), merchant: 'Otra tienda', total: 80, category: 'despensa', autoRecordExpense: true });
    const anular = core.executeOperation({ operation_type: 'finance.voidTransaction', payload: { id: conGasto.recordedTx.id }, source: { actor_type: 'USER', source_id: 'USER_UI' } });
    assert.ok(anular.success, anular.errors?.[0]?.description);
    assert.equal(fs.readFileSync(foto(core.config.filesDir).replace(guardado.relativePath, conGasto.relativePath), 'utf8'), 'otro', 'la foto sigue ahí');
    assert.ok(cuenta.id);

    const archivo = core.backupService.createArchive({ reason: 'prueba_tickets' });
    try {
      const copia = path.join(root, 'copia.tar.gz');
      fs.copyFileSync(archivo.filePath, copia);
      // Se borra la foto y se restaura: tiene que volver
      fs.rmSync(foto(core.config.filesDir));
      const r = await core.executeOperationAsync({ operation_type: 'restore.fromArchive', payload: { filePath: copia }, authorization: { approved: true, authorized_by: 'prueba', scope: 'restore.fromArchive' } });
      assert.ok(r.success, r.errors?.[0]?.description);
      assert.equal(fs.readFileSync(foto(core.config.filesDir), 'utf8'), contenido, 'la foto vuelve con el respaldo');
    } finally {
      core.backupService.discardArchive(archivo.workId);
    }
  } finally {
    core.shutdown();
    fs.rmSync(root, { recursive: true, force: true });
  }
});
