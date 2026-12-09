import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID, scryptSync } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { ERROR_CODES, NexusError } from '../../shared/errors.js';
import { SYSTEM_VERSION } from '../../core/system-service.js';
import { resolveInsideRoot } from './file-storage-service.js';

const ENCRYPTED_ARCHIVE_MAGIC = Buffer.from('NLENC1', 'ascii');

function encryptArchiveBuffer(plainBuf, passphrase) {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = scryptSync(String(passphrase), salt, 32);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plainBuf), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([ENCRYPTED_ARCHIVE_MAGIC, salt, iv, authTag, encrypted]);
}

function decryptArchiveBuffer(encBuf, passphrase) {
  if (typeof passphrase !== 'string' || !passphrase) {
    throw new NexusError(
      ERROR_CODES.VALIDATION_ERROR,
      'Este respaldo está cifrado. Ingresa la contraseña para poder importarlo.',
      { field: 'passphrase' }
    );
  }
  const minLength = ENCRYPTED_ARCHIVE_MAGIC.length + 16 + 12 + 16;
  if (encBuf.length <= minLength) {
    throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'Archivo cifrado corrupto o truncado.');
  }
  let offset = ENCRYPTED_ARCHIVE_MAGIC.length;
  const salt = encBuf.subarray(offset, offset + 16);
  offset += 16;
  const iv = encBuf.subarray(offset, offset + 12);
  offset += 12;
  const authTag = encBuf.subarray(offset, offset + 16);
  offset += 16;
  const ciphertext = encBuf.subarray(offset);

  try {
    const key = scryptSync(String(passphrase), salt, 32);
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } catch {
    throw new NexusError(
      ERROR_CODES.PERMISSION_DENIED,
      'Contraseña incorrecta o archivo cifrado alterado.',
      { field: 'passphrase', statusCode: 403 }
    );
  }
}

function quoteSql(value) {
  return `'${String(value).replaceAll("'", "''")}'`;
}

export function sha256File(filePath) {
  const hash = createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex');
}

export function listFilesRecursiveRelative(rootDir) {
  if (!fs.existsSync(rootDir)) return [];
  const results = [];
  function walk(currentDir, prefix) {
    const entries = fs.readdirSync(currentDir, { withFileTypes: true })
      .sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      const full = path.join(currentDir, entry.name);
      if (entry.isDirectory()) {
        walk(full, rel);
      } else if (entry.isFile()) {
        results.push({ relativePath: rel, fullPath: full });
      }
    }
  }
  walk(rootDir, '');
  return results;
}

export function checkSqliteFileIntegrity(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new NexusError(ERROR_CODES.NOT_FOUND, `No existe el archivo de base de datos: ${filePath}`);
  }
  const db = new DatabaseSync(filePath, { readOnly: true });
  try {
    const integrity = db.prepare('PRAGMA integrity_check').all().map(r => r.integrity_check);
    const fk = db.prepare('PRAGMA foreign_key_check').all();
    return {
      ok: integrity.length === 1 && integrity[0] === 'ok' && fk.length === 0,
      integrity,
      foreignKeyViolations: fk.length,
    };
  } finally {
    db.close();
  }
}

export function createBackupService({ config, persistenceService }) {
  const backupDir = config.backupDir;

  function ensureSafeName(name) {
    if (!name || typeof name !== 'string' || path.basename(name) !== name) {
      throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'Identificador o nombre de respaldo inválido.', {
        field: 'backup',
        remediation: 'Indica el ID del respaldo (por ejemplo: bkp_...). Consulta los disponibles con backup list.',
      });
    }
  }

  function resolveManifestPath(backupIdOrDir) {
    ensureSafeName(backupIdOrDir);
    const dirPath = path.join(backupDir, backupIdOrDir);
    const manifestPath = path.join(dirPath, 'manifest.json');
    if (fs.existsSync(manifestPath)) return { dirPath, manifestPath };
    throw new NexusError(ERROR_CODES.NOT_FOUND, `Respaldo no encontrado: ${backupIdOrDir}`, {
      entity: 'Backup',
      remediation: 'Ejecuta backup list para consultar los identificadores de respaldo existentes.',
    });
  }

  function readBackupManifests() {
    if (!fs.existsSync(backupDir)) return [];
    return fs.readdirSync(backupDir, { withFileTypes: true })
      .filter(d => d.isDirectory() && fs.existsSync(path.join(backupDir, d.name, 'manifest.json')))
      .map(d => {
        try {
          const m = JSON.parse(fs.readFileSync(path.join(backupDir, d.name, 'manifest.json'), 'utf8'));
          return { dirName: d.name, reason: String(m.reason ?? ''), createdAt: String(m.created_at ?? '') };
        } catch {
          return { dirName: d.name, reason: '', createdAt: '' };
        }
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.dirName.localeCompare(a.dirName));
  }

  function isoWeekKey(isoDate) {
    const d = new Date(`${isoDate.slice(0, 10)}T12:00:00Z`);
    const day = (d.getUTCDay() + 6) % 7;
    d.setUTCDate(d.getUTCDate() - day + 3);
    const firstThursday = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
    const week = 1 + Math.round(((d - firstThursday) / 86400000 - 3 + ((firstThursday.getUTCDay() + 6) % 7)) / 7);
    return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
  }

  /**
   * Retención escalonada: 7 diarios, 4 semanales, 6 mensuales (el más reciente de cada periodo).
   * Los respaldos `pre-*` y los creados con retention = Infinity nunca se rotan.
   */
  function pruneBackups(retention) {
    if (retention === Infinity) return;
    const all = readBackupManifests();
    const protectedNames = new Set(all.filter(b => b.reason.startsWith('pre-')).map(b => b.dirName));
    const candidates = all.filter(b => !protectedNames.has(b.dirName));

    const keep = new Set();
    if (Number.isInteger(retention) && retention > 0) {
      for (const b of candidates.slice(0, retention)) keep.add(b.dirName);
    } else {
      const dayKeys = new Set();
      const weekKeys = new Set();
      const monthKeys = new Set();
      for (const b of candidates) {
        const day = b.createdAt.slice(0, 10);
        const week = isoWeekKey(day || '1970-01-01');
        const month = day.slice(0, 7);
        if (dayKeys.size < 7 && !dayKeys.has(day)) {
          dayKeys.add(day);
          keep.add(b.dirName);
        }
        if (weekKeys.size < 4 && !weekKeys.has(week)) {
          weekKeys.add(week);
          keep.add(b.dirName);
        }
        if (monthKeys.size < 6 && !monthKeys.has(month)) {
          monthKeys.add(month);
          keep.add(b.dirName);
        }
      }
    }
    if (candidates[0]) keep.add(candidates[0].dirName);

    for (const b of candidates) {
      if (!keep.has(b.dirName)) {
        fs.rmSync(path.join(backupDir, b.dirName), { recursive: true, force: true });
      }
    }
  }

  return {
    ensureDaily({ maxAgeHours = 24, nowMs = Date.now() } = {}) {
      const latest = this.listBackups()[0] ?? null;
      const ageHours = latest ? (nowMs - Date.parse(latest.created_at)) / 3600000 : Infinity;
      if (latest && Number.isFinite(ageHours) && ageHours < maxAgeHours) {
        return { created: false, latestBackup: latest };
      }
      const backup = this.createBackup({ reason: 'daily-auto', retention: null });
      return { created: true, backup };
    },

    createBackup({ reason = 'manual', retention = 10, includeFiles = true } = {}) {
      fs.mkdirSync(backupDir, { recursive: true });
      const db = persistenceService.getReadDatabase();
      const id = `bkp_${new Date().toISOString().replaceAll(':', '-').replaceAll('.', '-')}_${randomUUID().slice(0, 8)}`;
      const packageDir = path.join(backupDir, id);
      fs.mkdirSync(packageDir, { recursive: true });
      const dbDest = path.join(packageDir, 'nexus-lunar.sqlite');

      try {
        // DB-005 / NL-MASTER-05 §42: VACUUM INTO garantiza copia consistente incluso en modo WAL
        db.exec(`VACUUM INTO ${quoteSql(dbDest)}`);
        const check = checkSqliteFileIntegrity(dbDest);
        if (!check.ok) {
          throw new NexusError(ERROR_CODES.INTEGRITY_ERROR, 'El respaldo generado no superó la verificación de integridad.', {
            details: check,
          });
        }

        const dbSha256 = sha256File(dbDest);
        const dbSize = fs.statSync(dbDest).size;
        const backedFiles = [];

        if (includeFiles && fs.existsSync(config.filesDir)) {
          const filesDestRoot = path.join(packageDir, 'files');
          const entries = listFilesRecursiveRelative(config.filesDir);
          if (entries.length > 0) {
            for (const entry of entries) {
              const dst = resolveInsideRoot(filesDestRoot, entry.relativePath);
              fs.mkdirSync(path.dirname(dst), { recursive: true });
              fs.copyFileSync(entry.fullPath, dst);
              backedFiles.push({
                name: entry.relativePath,
                size_bytes: fs.statSync(dst).size,
                sha256: sha256File(dst),
              });
            }
          }
        }

        const manifest = {
          id,
          created_at: new Date().toISOString(),
          reason,
          app_version: SYSTEM_VERSION,
          schema_version: persistenceService.getSchemaVersion(),
          database: {
            file: 'nexus-lunar.sqlite',
            size_bytes: dbSize,
            sha256: dbSha256,
            integrity: 'ok',
          },
          files: backedFiles,
          excludes_secrets: true,
        };

        fs.writeFileSync(path.join(packageDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, { flag: 'wx' });

        try {
          db.prepare(`
            INSERT INTO backup_history (id, file_name, location, reason, app_version, schema_version, size_bytes, sha256, verified, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
          `).run(id, 'nexus-lunar.sqlite', packageDir, reason, manifest.app_version, manifest.schema_version, dbSize, dbSha256, manifest.created_at);
        } catch {
          // Antes de v7 la tabla backup_history puede no existir aún
        }

        pruneBackups(retention);
        return manifest;
      } catch (err) {
        fs.rmSync(packageDir, { recursive: true, force: true });
        if (err instanceof NexusError) throw err;
        throw new NexusError(ERROR_CODES.PERSISTENCE_ERROR, `Error creando respaldo: ${err.message}`);
      }
    },

    listBackups() {
      if (!fs.existsSync(backupDir)) return [];
      return fs.readdirSync(backupDir, { withFileTypes: true })
        .filter(d => d.isDirectory() && fs.existsSync(path.join(backupDir, d.name, 'manifest.json')))
        .map(d => {
          const manifestPath = path.join(backupDir, d.name, 'manifest.json');
          const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
          return { ...manifest, location: path.join(backupDir, d.name) };
        })
        .sort((a, b) => b.created_at.localeCompare(a.created_at));
    },

    getBackup(id) {
      const { dirPath, manifestPath } = resolveManifestPath(id);
      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      return { ...manifest, location: dirPath };
    },

    getBackupMetadata(id) {
      return this.getBackup(id);
    },

    verifyBackup(id) {
      const { dirPath, manifestPath } = resolveManifestPath(id);
      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      const dbPath = path.join(dirPath, manifest.database?.file ?? 'nexus-lunar.sqlite');
      const errors = [];

      if (!fs.existsSync(dbPath)) {
        errors.push('Archivo de base de datos ausente en el paquete.');
      } else {
        const actualHash = sha256File(dbPath);
        if (actualHash !== manifest.database?.sha256) {
          errors.push('Hash SHA-256 de la base de datos no coincide con el manifiesto.');
        }
        const integrity = checkSqliteFileIntegrity(dbPath);
        if (!integrity.ok) {
          errors.push(`PRAGMA integrity_check/foreign_key_check fallido: ${JSON.stringify(integrity)}`);
        }
      }

      const filesRoot = path.join(dirPath, 'files');
      const manifestNames = new Set();
      for (const fileInfo of manifest.files ?? []) {
        try {
          const fPath = resolveInsideRoot(filesRoot, fileInfo.name);
          manifestNames.add(fileInfo.name);
          if (!fs.existsSync(fPath)) {
            errors.push(`Archivo asociado faltante: ${fileInfo.name}`);
          } else {
            const actualSize = fs.statSync(fPath).size;
            if (fileInfo.size_bytes !== undefined && actualSize !== fileInfo.size_bytes) {
              errors.push(`Tamaño alterado en archivo asociado: ${fileInfo.name}`);
            }
            if (sha256File(fPath) !== fileInfo.sha256) {
              errors.push(`Hash SHA-256 alterado en archivo asociado: ${fileInfo.name}`);
            }
          }
        } catch (err) {
          errors.push(`Ruta inválida en manifiesto (${fileInfo.name}): ${err.message}`);
        }
      }

      if (fs.existsSync(filesRoot)) {
        const diskFiles = listFilesRecursiveRelative(filesRoot);
        for (const df of diskFiles) {
          if (!manifestNames.has(df.relativePath)) {
            errors.push(`Archivo no declarado en manifiesto dentro del respaldo: ${df.relativePath}`);
          }
        }
      }

      return {
        id: manifest.id,
        ok: errors.length === 0,
        schema_version: manifest.schema_version,
        app_version: manifest.app_version,
        files_verified: (manifest.files ?? []).length,
        errors,
      };
    },

    deleteBackup(id, { allowDeleteLast = false } = {}) {
      const { dirPath } = resolveManifestPath(id);
      const all = this.listBackups();
      if (all.length <= 1 && !allowDeleteLast) {
        throw new NexusError(
          ERROR_CODES.CONFLICT,
          'No se puede eliminar la última copia de respaldo recuperable sin decisión explícita.',
          { remediation: 'Crea un respaldo nuevo o confirma allowDeleteLast: true.' }
        );
      }
      fs.rmSync(dirPath, { recursive: true, force: true });
      return { id, deleted: true };
    },

    exportPortableArchive(backupId, { passphrase = null } = {}) {
      const { manifestPath } = resolveManifestPath(backupId);
      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      const tempRoot = config.tempDir || path.join(path.dirname(backupDir), 'tmp');
      fs.mkdirSync(tempRoot, { recursive: true });
      const tmpArchive = path.join(tempRoot, `${backupId}-${randomUUID().slice(0, 8)}.tar.gz`);
      try {
        execFileSync('tar', ['-czf', tmpArchive, '-C', backupDir, backupId], { stdio: 'pipe' });
        const rawBuf = fs.readFileSync(tmpArchive);
        const useEncryption = typeof passphrase === 'string' && passphrase.length > 0;
        const outBuf = useEncryption ? encryptArchiveBuffer(rawBuf, passphrase) : rawBuf;
        const archiveHash = createHash('sha256').update(outBuf).digest('hex');
        return {
          backupId,
          filename: useEncryption ? `${backupId}.tar.gz.enc` : `${backupId}.tar.gz`,
          mimeType: useEncryption ? 'application/octet-stream' : 'application/gzip',
          encrypted: useEncryption,
          size_bytes: outBuf.length,
          sha256: archiveHash,
          schema_version: manifest.schema_version,
          base64: outBuf.toString('base64'),
        };
      } catch (err) {
        if (err instanceof NexusError) throw err;
        throw new NexusError(ERROR_CODES.PERSISTENCE_ERROR, `Error exportando respaldo portátil: ${err.message}`);
      } finally {
        fs.rmSync(tmpArchive, { force: true });
      }
    },

    importPortableArchive({ filename = 'backup.tar.gz', base64Content, passphrase = null } = {}) {
      if (typeof base64Content !== 'string' || !base64Content.trim()) {
        throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'base64Content es obligatorio para importar un respaldo.', {
          field: 'base64Content',
        });
      }
      const cleaned = base64Content.trim().replace(/^data:[^;]+;base64,/i, '');
      const rawBuf = Buffer.from(cleaned, 'base64');
      if (rawBuf.length === 0) {
        throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'El archivo de respaldo está vacío o no es base64 válido.', {
          field: 'base64Content',
        });
      }
      const isEncrypted =
        rawBuf.length > ENCRYPTED_ARCHIVE_MAGIC.length &&
        rawBuf.subarray(0, ENCRYPTED_ARCHIVE_MAGIC.length).equals(ENCRYPTED_ARCHIVE_MAGIC);
      const archiveBuf = isEncrypted ? decryptArchiveBuffer(rawBuf, passphrase) : rawBuf;

      const tempRootBase = config.tempDir || path.join(path.dirname(backupDir), 'tmp');
      fs.mkdirSync(tempRootBase, { recursive: true });
      fs.mkdirSync(backupDir, { recursive: true });
      const workDir = fs.mkdtempSync(path.join(tempRootBase, 'bkp-import-'));
      const tmpArchive = path.join(workDir, path.basename(String(filename || 'backup.tar.gz')));
      const extractDir = path.join(workDir, 'extract');
      let destDir = null;

      try {
        fs.writeFileSync(tmpArchive, archiveBuf);
        const listOut = execFileSync('tar', ['-tzf', tmpArchive], { encoding: 'utf8', stdio: 'pipe' });
        const entries = listOut.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
        if (entries.length === 0) {
          throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'El archivo .tar.gz no contiene entradas válidas.');
        }
        for (const entry of entries) {
          const normalized = entry.replace(/^\.\//, '');
          if (normalized.startsWith('/') || normalized.split('/').includes('..')) {
            throw new NexusError(ERROR_CODES.VALIDATION_ERROR, `Ruta insegura detectada dentro del respaldo: ${entry}`);
          }
        }

        fs.mkdirSync(extractDir, { recursive: true });
        execFileSync('tar', ['-xzf', tmpArchive, '-C', extractDir, '--no-same-owner'], { stdio: 'pipe' });

        function assertNoSymlinks(dir) {
          for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
            const full = path.join(dir, item.name);
            const stat = fs.lstatSync(full);
            if (stat.isSymbolicLink()) {
              throw new NexusError(ERROR_CODES.VALIDATION_ERROR, `Enlace simbólico no permitido en respaldo: ${item.name}`);
            }
            if (stat.isDirectory()) assertNoSymlinks(full);
          }
        }
        assertNoSymlinks(extractDir);

        const topEntries = fs.readdirSync(extractDir, { withFileTypes: true });
        let pkgSourceDir = null;
        if (topEntries.some((e) => e.isFile() && e.name === 'manifest.json')) {
          pkgSourceDir = extractDir;
        } else {
          const topDirs = topEntries.filter((e) => e.isDirectory());
          if (topDirs.length !== 1) {
            throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'El paquete debe contener una carpeta raíz única con manifest.json.');
          }
          pkgSourceDir = path.join(extractDir, topDirs[0].name);
        }

        const srcManifestPath = path.join(pkgSourceDir, 'manifest.json');
        if (!fs.existsSync(srcManifestPath)) {
          throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'Falta manifest.json dentro del archivo de respaldo.');
        }

        const rawManifest = JSON.parse(fs.readFileSync(srcManifestPath, 'utf8'));
        const baseId = typeof rawManifest?.id === 'string' && rawManifest.id.trim()
          ? path.basename(rawManifest.id.trim())
          : `bkp_imp_${randomUUID().slice(0, 8)}`;
        ensureSafeName(baseId);

        let finalId = baseId;
        if (fs.existsSync(path.join(backupDir, finalId))) {
          finalId = `${baseId}_imp_${randomUUID().slice(0, 6)}`;
        }
        destDir = path.join(backupDir, finalId);
        fs.cpSync(pkgSourceDir, destDir, { recursive: true });

        if (rawManifest.id !== finalId) {
          rawManifest.id = finalId;
          fs.writeFileSync(path.join(destDir, 'manifest.json'), `${JSON.stringify(rawManifest, null, 2)}\n`, 'utf8');
        }

        const verification = this.verifyBackup(finalId);
        if (!verification.ok) {
          throw new NexusError(ERROR_CODES.INTEGRITY_ERROR, 'El respaldo importado no superó la verificación de integridad.', {
            details: verification.errors,
          });
        }

        return {
          imported: true,
          backup: this.getBackup(finalId),
          verification,
        };
      } catch (err) {
        if (destDir && fs.existsSync(destDir)) {
          fs.rmSync(destDir, { recursive: true, force: true });
        }
        if (err instanceof NexusError) throw err;
        throw new NexusError(ERROR_CODES.PERSISTENCE_ERROR, `No se pudo importar el respaldo portátil: ${err.message}`);
      } finally {
        fs.rmSync(workDir, { recursive: true, force: true });
      }
    },
  };
}
