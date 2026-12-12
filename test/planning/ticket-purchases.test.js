// Bloque C: un ticket actualiza gasto, historial de compras, precio y despensa.
// Solo datos ficticios.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createNexusCore } from '../../src/core/nexus-core.js';
import { seedDemo40Database } from '../../scripts/seed-demo-40.js';
import { matchFood, parseConcept } from '../../src/domain/inventory/ticket-items.js';

const ALIMENTOS = [
  { id: 'alimento.huevo_entero', nombre: 'Huevo entero' },
  { id: 'alimento.frijol_negro_cocido', nombre: 'Frijol negro cocido' },
  { id: 'alimento.jitomate', nombre: 'Jitomate' },
  { id: 'alimento.yogur_griego', nombre: 'Yogur griego natural' },
];

test('renglones: unidades, tamaños en el texto y alimentos; ante la duda no liga', () => {
  assert.deepEqual(parseConcept({ descripcion: 'Frijol negro 900 g', precio: 39.5 }), { nombre: 'Frijol negro', unit: 'kg', quantity: 0.9, precio: 39.5, unit_price: 39.5 / 0.9 });
  assert.equal(parseConcept({ descripcion: 'Leche', cantidad: 2, unidad: 'L', precio: 56 }).unit_price, 28);
  // Lo que Gemma 4 12B devolvió en la prueba real
  assert.equal(parseConcept({ nombre: 'Frijol negro 900 g', cantidad: 1, unidad: 'g', precio: 39.5 }).quantity, 0.9);
  assert.equal(parseConcept({ nombre: 'Frijol negro 900 g', cantidad: 900, unidad: 'g', precio: 39.5 }).quantity, 0.9);
  assert.equal(parseConcept({ nombre: 'Pan', cantidad: 1, unidad: 'g', precio: 30 }).unit, 'unit');
  assert.equal(parseConcept({ descripcion: 'IVA', precio: 10 }), null);
  assert.equal(parseConcept({ descripcion: 'Pan' }), null, 'sin precio no sirve para el historial');
  assert.equal(matchFood('Huevo blanco', ALIMENTOS).id, 'alimento.huevo_entero');
  assert.equal(matchFood('Jitomates', ALIMENTOS).id, 'alimento.jitomate');
  assert.equal(matchFood('Yogur griego', ALIMENTOS).id, 'alimento.yogur_griego');
  assert.equal(matchFood('Frijol negro', ALIMENTOS), null, 'el precio de lo cocido no es el de lo crudo');
  assert.equal(matchFood('Detergente', ALIMENTOS), null);
});

test('un gasto con conceptos de Gemini actualiza Finanzas, compras, precio y despensa, y la compra se puede deshacer', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-ticket-'));
  const dataDir = path.join(root, 'data');
  const carpeta = path.join(root, 'AsistentePersonal');
  fs.mkdirSync(carpeta);
  await seedDemo40Database({ dataDir, backupDir: path.join(root, 'b') });
  const core = createNexusCore({ dataDir, backupDir: path.join(root, 'b'), timezone: 'America/Mexico_City', nowFn: () => new Date('2026-12-04T18:00:00Z') });
  try {
    core.bridgeService.setFolder(carpeta);
    core.bridgeService.processInbox();
    const cuenta = core.financialAccountService.listAccounts({ status: 'ACTIVE' })[0];
    const antes = core.financialTransactionService.listTransactions({}).length;
    fs.writeFileSync(path.join(carpeta, 'AGemini/capturas/2026-12-04_1200_ticket.json'), JSON.stringify({
      formato: 'nexus-puente/2', origen: 'gemini', eventos: [{ event_id: 't-1', tipo: 'gasto', datos: { fecha: '2026-12-04', total: 122, comercio: 'Super ficticio', cuenta: cuenta.name, conceptos: [{ descripcion: 'Huevo blanco', cantidad: 1, unidad: 'kg', precio: 86 }, { descripcion: 'Jitomate', cantidad: 1.2, unidad: 'kg', precio: 36 }] } }],
    }));
    const r = core.bridgeService.processInbox();
    assert.equal(r.informe[0].resultados[0].estado, 'aplicado', JSON.stringify(r.informe));
    assert.equal(core.financialTransactionService.listTransactions({}).length, antes + 1, 'el gasto se cuenta una sola vez');
    const acuse = JSON.parse(fs.readFileSync(path.join(carpeta, 'NexusLunar/acuses/gemini-capturas-2026-12-04_1200_ticket.json'), 'utf8'));
    const compra = core.purchaseService.listPurchases({}).find((p) => p.supplier === 'Super ficticio');
    assert.ok(compra, JSON.stringify([acuse, core.purchaseService.listPurchases({}).slice(0, 3), core.externalEventsRepository?.find?.('agente:gemini:t-1')]));
    assert.equal(compra.total_amount, 122);
    assert.equal(core.foodPriceService.realPrices('2026-12-04')['alimento.huevo_entero']?.dinero_centavos_por_kg ?? core.foodPriceService.realPrices('2026-12-05')['alimento.huevo_entero'].dinero_centavos_por_kg, 8600);
    const enTicket = () => core.persistenceService.getDatabase().prepare("SELECT COALESCE(SUM(quantity), 0) AS q FROM inventories WHERE location = 'ticket'").get().q;
    assert.equal(enTicket(), 2.2);
    assert.ok(!core.foodPriceService.pantry().some((x) => x.alimento === 'alimento.jitomate'), 'el plan no descuenta lo del ticket');
    const entrada = core.actionLogService.list({}).find((e) => /Compra de un ticket/.test(e.summary));
    const undo = await core.executeOperationAsync({ operation_type: 'actionlog.undo', payload: { id: entrada.id }, source: { actor_type: 'USER' } });
    assert.equal(undo.success, true, JSON.stringify(undo.errors));
    assert.equal(enTicket(), 0);
    assert.equal(core.purchaseService.getPurchase(compra.id).status, 'CANCELLED');
  } finally {
    core.shutdown();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('el mismo ticket por dos caminos no se cuenta dos veces', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-ticket2-'));
  const dataDir = path.join(root, 'data');
  const carpeta = path.join(root, 'AsistentePersonal');
  fs.mkdirSync(carpeta);
  await seedDemo40Database({ dataDir, backupDir: path.join(root, 'b') });
  const core = createNexusCore({ dataDir, backupDir: path.join(root, 'b'), timezone: 'America/Mexico_City', nowFn: () => new Date('2026-12-04T18:00:00Z') });
  try {
    core.bridgeService.setFolder(carpeta);
    core.bridgeService.processInbox();
    const gastos = () => core.financialTransactionService.listTransactions({}).length;
    const deGemini = (id, total, nombre) => {
      fs.writeFileSync(path.join(carpeta, `AGemini/capturas/${nombre}.json`), JSON.stringify({ formato: 'nexus-puente/2', origen: 'gemini', eventos: [{ event_id: id, tipo: 'gasto', datos: { fecha: '2026-12-04', total, comercio: 'Tienda ficticia', cuenta: core.financialAccountService.listAccounts({ status: 'ACTIVE' })[0].name } }] }));
      return core.bridgeService.processInbox().informe[0].resultados[0];
    };
    const subir = (bytes, total) => core.ecosystemHubService.saveReceipt({ filename: 'ticket.png', base64Content: Buffer.from(bytes).toString('base64'), total, date: '2026-12-04', analyzeWithVision: false });

    // Primero el texto y luego la imagen
    assert.equal(deGemini('r-1', 77.5, 'a').estado, 'aplicado');
    const antes = gastos();
    const foto = await subir('foto-uno', 77.5);
    assert.equal(gastos(), antes);
    assert.match(JSON.stringify(foto), /No lo conté otra vez/);

    // Primero la imagen y luego el texto: queda en duda hasta que decidas
    await subir('foto-dos', 88.25);
    const conFoto = gastos();
    const r = deGemini('r-2', 88.25, 'b');
    assert.equal(r.estado, 'cuarentena');
    assert.match(r.motivo, /Parece repetido/);
    assert.equal(gastos(), conFoto);
    core.bridgeService.resolveQuarantine(core.bridgeService.listQuarantine()[0].event_id, 'aplicar');
    assert.equal(gastos(), conFoto + 1, 'si es otra compra, se aplica');
  } finally {
    core.shutdown();
    fs.rmSync(root, { recursive: true, force: true });
  }
});
