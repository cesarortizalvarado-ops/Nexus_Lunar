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

  // Nexus no guarda respaldos por su cuenta (decisión R-1): todo paquete se arma
  // en una carpeta de trabajo temporal y se borra en cuanto se entrega al usuario.
  const tempRoot = () => {
    const root = path.join(config.tempDir || path.join(path.dirname(backupDir), 'tmp'), 'respaldos');
    fs.mkdirSync(root, { recursive: true });
    return root;
  };
  const WORK_PREFIXES = ['armar-', 'abrir-', 'migracion-'];
  function makeWorkDir(prefix) {
    return fs.mkdtempSync(path.join(tempRoot(), prefix));
  }
  function workDirFromId(workId) {
    const name = path.basename(String(workId || ''));
    if (!name || name !== workId || !WORK_PREFIXES.some((pre) => name.startsWith(pre))) {
      throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'Identificador de trabajo temporal inválido.', { field: 'workId' });
    }
    return path.join(tempRoot(), name);
  }
  // Limpia trabajos temporales que quedaron de una sesión que se cerró a medias
  function sweepStaleWork({ maxAgeMs = 60 * 60 * 1000 } = {}) {
    const root = tempRoot();
    for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
      if (!entry.isDirectory() || !WORK_PREFIXES.some((pre) => entry.name.startsWith(pre))) continue;
      if (entry.name.startsWith('migracion-')) continue; // solo queda si una actualización falló: se conserva
      const full = path.join(root, entry.name);
      if (Date.now() - fs.statSync(full).mtimeMs > maxAgeMs) fs.rmSync(full, { recursive: true, force: true });
    }
  }

  function verifyPackageDir(dirPath) {
    const manifestPath = path.join(dirPath, 'manifest.json');
    if (!fs.existsSync(manifestPath)) {
      throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'Falta manifest.json dentro del respaldo.');
    }
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    const dbPath = path.join(dirPath, path.basename(manifest.database?.file ?? 'nexus-lunar.sqlite'));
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
      for (const df of listFilesRecursiveRelative(filesRoot)) {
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
  }

  function tarPackage(workDir, packageName, passphrase) {
    const rawArchive = path.join(workDir, `${packageName}.tar.gz`);
    execFileSync('tar', ['-czf', rawArchive, '-C', workDir, packageName], { stdio: 'pipe' });
    const useEncryption = typeof passphrase === 'string' && passphrase.length > 0;
    let filePath = rawArchive;
    if (useEncryption) {
      filePath = `${rawArchive}.enc`;
      fs.writeFileSync(filePath, encryptArchiveBuffer(fs.readFileSync(rawArchive), passphrase));
      fs.rmSync(rawArchive, { force: true });
    }
    fs.rmSync(path.join(workDir, packageName), { recursive: true, force: true });
    return {
      filePath,
      filename: path.basename(filePath),
      mimeType: useEncryption ? 'application/octet-stream' : 'application/gzip',
      encrypted: useEncryption,
      size_bytes: fs.statSync(filePath).size,
      sha256: sha256File(filePath),
    };
  }

  return {
    /**
     * Arma el paquete de respaldo dentro de `root` (carpeta que decide quien llama).
     * Nexus ya no tiene carpeta propia de respaldos: el archivo se entrega al usuario.
     */
    createBackup({ reason = 'manual', root = null, includeFiles = true } = {}) {
      if (!root) {
        throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'createBackup necesita la carpeta donde armar el paquete (root).', { field: 'root' });
      }
      fs.mkdirSync(root, { recursive: true });
      const db = persistenceService.getReadDatabase();
      const id = `bkp_${new Date().toISOString().replaceAll(':', '-').replaceAll('.', '-')}_${randomUUID().slice(0, 8)}`;
      const packageDir = path.join(root, id);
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

        return { ...manifest, location: packageDir };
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

    // Última vez que el usuario respaldó (las copias temporales de actualización no cuentan)
    lastUserBackup() {
      try {
        const row = persistenceService.getReadDatabase()
          .prepare("SELECT id, created_at FROM backup_history WHERE reason NOT LIKE 'pre-%' ORDER BY created_at DESC LIMIT 1")
          .get();
        return row ? { id: row.id, created_at: row.created_at } : null;
      } catch {
        return null;
      }
    },

    // Respaldos antiguos que quedaron en la carpeta interna (antes de la decisión R-1)
    verifyBackup(id) {
      const { dirPath } = resolveManifestPath(id);
      return verifyPackageDir(dirPath);
    },

    verifyPackageDir,

    // Borra un respaldo antiguo de la carpeta interna; solo lo pide el usuario (R-6)
    deleteBackup(id) {
      const { dirPath } = resolveManifestPath(id);
      fs.rmSync(dirPath, { recursive: true, force: true });
      return { id, deleted: true };
    },

    /**
     * R-2: respaldo de los datos actuales como un solo archivo para que el usuario
     * lo guarde donde quiera. Queda en una carpeta temporal hasta que se entrega
     * (discardArchive); nunca en una carpeta de respaldos de Nexus.
     */
    createArchive({ reason = 'manual', passphrase = null } = {}) {
      sweepStaleWork();
      const workDir = makeWorkDir('armar-');
      try {
        const manifest = this.createBackup({ reason, root: workDir });
        const archive = tarPackage(workDir, manifest.id, passphrase);
        return {
          workId: path.basename(workDir),
          backupId: manifest.id,
          created_at: manifest.created_at,
          schema_version: manifest.schema_version,
          ...archive,
        };
      } catch (err) {
        fs.rmSync(workDir, { recursive: true, force: true });
        throw err;
      }
    },

    // R-6: lleva un respaldo antiguo de la carpeta interna a un archivo para el usuario
    archiveLegacyBackup(backupId, { passphrase = null } = {}) {
      const { dirPath } = resolveManifestPath(backupId);
      sweepStaleWork();
      const workDir = makeWorkDir('armar-');
      try {
        fs.cpSync(dirPath, path.join(workDir, backupId), { recursive: true });
        const archive = tarPackage(workDir, backupId, passphrase);
        return { workId: path.basename(workDir), backupId, ...archive };
      } catch (err) {
        fs.rmSync(workDir, { recursive: true, force: true });
        throw err;
      }
    },

    // Borra la carpeta de trabajo temporal en cuanto el archivo se entregó
    discardArchive(workId) {
      fs.rmSync(workDirFromId(workId), { recursive: true, force: true });
      return { discarded: true };
    },

    // Para pruebas y para la ventana: ruta del archivo listo para entregar
    archivePath(workId, filename) {
      const dir = workDirFromId(workId);
      const full = path.join(dir, path.basename(String(filename || '')));
      if (!fs.existsSync(full)) throw new NexusError(ERROR_CODES.NOT_FOUND, 'El archivo de respaldo ya no está disponible; vuelve a respaldar.');
      return full;
    },

    // Tras una actualización exitosa ya no hace falta ninguna copia de actualizaciones anteriores
    discardMigrationCopies() {
      const root = tempRoot();
      let n = 0;
      for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
        if (entry.isDirectory() && entry.name.startsWith('migracion-')) {
          fs.rmSync(path.join(root, entry.name), { recursive: true, force: true });
          n += 1;
        }
      }
      return { discarded: n };
    },

    // Copia de seguridad temporal antes de actualizar la base (R-5): se borra sola si todo sale bien
    createMigrationSafetyCopy() {
      const workDir = makeWorkDir('migracion-');
      const manifest = this.createBackup({ reason: 'pre-migration', root: workDir });
      return { workId: path.basename(workDir), id: manifest.id, location: manifest.location, created_at: manifest.created_at };
    },

    /**
     * R-3: abre un archivo de respaldo que eligió el usuario, en una carpeta temporal,
     * y lo verifica. No lo copia a ninguna carpeta de Nexus. Quien llama debe usar
     * discardArchive(workId) al terminar.
     */
    openArchive({ filePath = null, buffer = null, base64Content = null, filename = 'respaldo.tar.gz', passphrase = null } = {}) {
      let rawBuf = buffer;
      if (!rawBuf && filePath) rawBuf = fs.readFileSync(filePath);
      if (!rawBuf && typeof base64Content === 'string') {
        rawBuf = Buffer.from(base64Content.trim().replace(/^data:[^;]+;base64,/i, ''), 'base64');
      }
      if (!rawBuf || rawBuf.length === 0) {
        throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'El archivo de respaldo está vacío.', { field: 'archivo' });
      }
      const isEncrypted =
        rawBuf.length > ENCRYPTED_ARCHIVE_MAGIC.length &&
        rawBuf.subarray(0, ENCRYPTED_ARCHIVE_MAGIC.length).equals(ENCRYPTED_ARCHIVE_MAGIC);
      const archiveBuf = isEncrypted ? decryptArchiveBuffer(rawBuf, passphrase) : rawBuf;

      sweepStaleWork();
      const workDir = makeWorkDir('abrir-');
      const tmpArchive = path.join(workDir, 'archivo.tar.gz');
      const extractDir = path.join(workDir, 'extract');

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

        const manifest = JSON.parse(fs.readFileSync(srcManifestPath, 'utf8'));
        const verification = verifyPackageDir(pkgSourceDir);
        if (!verification.ok) {
          throw new NexusError(ERROR_CODES.INTEGRITY_ERROR, 'El respaldo está dañado o fue alterado: no se puede usar.', {
            details: verification.errors,
          });
        }
        fs.rmSync(tmpArchive, { force: true });
        return {
          workId: path.basename(workDir),
          backup: { ...manifest, location: pkgSourceDir },
          verification,
        };
      } catch (err) {
        fs.rmSync(workDir, { recursive: true, force: true });
        if (err instanceof NexusError) throw err;
        throw new NexusError(ERROR_CODES.VALIDATION_ERROR, `El archivo no es un respaldo de Nexus válido: ${err.message}`);
      }
    },
  };
}
