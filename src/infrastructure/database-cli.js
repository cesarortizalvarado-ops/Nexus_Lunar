// Respaldos por terminal (R-1 a R-6). Nexus no guarda copias por su cuenta:
// tú dices en qué carpeta dejar el archivo y de qué archivo restaurar.
//
//   npm run db:backup  -- <carpeta destino>              Respalda y deja el .tar.gz en esa carpeta
//   npm run db:verify  -- <archivo.tar.gz>               Revisa que un respaldo esté sano
//   npm run db:restore -- <archivo.tar.gz> --confirm-restore
//                                                        Reemplaza los datos actuales por los del archivo
//   npm run db:list                                      Respaldos antiguos que quedaron dentro de Nexus
//   npm run db:list    -- --guardar-en <carpeta>         Los lleva todos a esa carpeta como .tar.gz
import fs from 'node:fs';
import path from 'node:path';
import { createNexusCore } from '../core/nexus-core.js';

const args = process.argv.slice(2);
const [command, target] = args;
const confirmed = args.includes('--confirm-restore');
const saveIdx = args.indexOf('--guardar-en');
const saveTo = saveIdx >= 0 ? args[saveIdx + 1] : null;
const passIdx = args.indexOf('--contrasena');
const passphrase = passIdx >= 0 ? args[passIdx + 1] : null;

const USAGE = [
  'Uso:',
  '  npm run db:backup  -- <carpeta destino>',
  '  npm run db:verify  -- <archivo.tar.gz>',
  '  npm run db:restore -- <archivo.tar.gz> --confirm-restore',
  '  npm run db:list    [-- --guardar-en <carpeta>]',
].join('\n');

const runtimeTimezone =
  process.env.NEXUS_LUNAR_TIMEZONE ??
  Intl.DateTimeFormat().resolvedOptions().timeZone ??
  'UTC';

function fail(message, code = 1) {
  console.error(message);
  process.exitCode = code;
}

function copyArchiveTo(core, archive, folder) {
  const dest = path.resolve(folder);
  fs.mkdirSync(dest, { recursive: true });
  const final = path.join(dest, archive.filename);
  fs.copyFileSync(core.backupService.archivePath(archive.workId, archive.filename), final);
  core.backupService.discardArchive(archive.workId);
  return final;
}

async function main() {
  if (!['backup', 'verify', 'restore', 'list'].includes(command)) return fail(USAGE, 2);
  if (command === 'backup' && (!target || target.startsWith('--'))) return fail(`Indica en qué carpeta guardar el respaldo.\n${USAGE}`, 2);
  if ((command === 'verify' || command === 'restore') && (!target || !fs.existsSync(target))) {
    return fail(`Indica un archivo de respaldo que exista.\n${USAGE}`, 2);
  }
  const core = createNexusCore({ timezone: runtimeTimezone });
  try {
    let resp;
    if (command === 'backup') {
      resp = await core.executeOperationAsync({ operation_type: 'backup.archive.create', payload: { reason: 'cli-manual', passphrase } });
      if (resp.success) {
        const final = copyArchiveTo(core, resp.result, target);
        console.log(JSON.stringify({ guardado_en: final, tamano_bytes: resp.result.size_bytes, sha256: resp.result.sha256, cifrado: resp.result.encrypted }, null, 2));
        return;
      }
    } else if (command === 'verify') {
      resp = await core.executeOperationAsync({ operation_type: 'backup.archive.inspect', payload: { filePath: path.resolve(target), passphrase } });
      if (resp.success && !resp.result?.verification?.ok) process.exitCode = 1;
    } else if (command === 'restore') {
      resp = await core.executeOperationAsync({
        operation_type: 'restore.fromArchive',
        payload: { filePath: path.resolve(target), passphrase },
        authorization: confirmed ? { approved: true, authorized_by: 'DB_CLI_USER', scope: 'restore.fromArchive' } : null,
      });
    } else if (command === 'list') {
      resp = await core.executeOperationAsync({ operation_type: 'backup.list' });
      if (resp.success && saveTo) {
        const saved = [];
        for (const b of resp.result) {
          const a = await core.executeOperationAsync({ operation_type: 'backup.legacy.archive', payload: { id: b.id } });
          if (!a.success) return fail(JSON.stringify(a.errors?.[0] ?? {}, null, 2));
          saved.push(copyArchiveTo(core, a.result, saveTo));
        }
        console.log(JSON.stringify({ guardados: saved }, null, 2));
        return;
      }
      if (resp.success) {
        console.log(JSON.stringify(resp.result.map((b) => ({ id: b.id, fecha: b.created_at, motivo: b.reason, esquema: b.schema_version })), null, 2));
        return;
      }
    }

    if (!resp.success) {
      const e = resp.errors?.[0] ?? {};
      return fail(JSON.stringify({ error: e.code ?? 'ERROR', message: e.description, remediation: e.remediation ?? null }, null, 2));
    }
    console.log(JSON.stringify(resp.result, null, 2));
  } finally {
    core.shutdown();
  }
}

main();
