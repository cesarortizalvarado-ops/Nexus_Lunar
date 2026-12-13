# Sincronizar `AsistentePersonal` con Google Drive en Kubuntu

Con esto, la carpeta `~/AsistentePersonal` de tu computadora y la carpeta `AsistentePersonal` de tu Drive quedan iguales. Nexus lee y escribe en la local; Gemini y Muse, en la de Drive; rclone las mantiene sincronizadas.

**Requisito:** rclone instalado (`rclone version` debe mostrar 1.66 o más nueva).

---

## Paso 1. Conectar tu cuenta de Google (una sola vez)

```bash
rclone config
```

Responde así (lo que no aparece aquí, déjalo vacío y presiona Enter):

| Pregunta | Respuesta |
|---|---|
| `n) New remote` … | `n` |
| `name>` | `gdrive` |
| `Storage>` | `drive` |
| `client_id>` / `client_secret>` | Enter (vacío) |
| `scope>` | `1` (acceso completo; hace falta para ver los archivos que crean Gemini y Muse) |
| `service_account_file>` | Enter |
| `Edit advanced config?` | `n` |
| `Use web browser to automatically authenticate?` | `y`: se abre el navegador; entra con tu cuenta de Google y acepta |
| `Configure this as a Shared Drive?` | `n` |
| `Keep this "gdrive" remote?` | `y`, luego `q` para salir |

Para comprobar que quedó conectada (lista las carpetas de tu Drive):

```bash
rclone lsd gdrive:
```

## Paso 2. Instalar la sincronización automática

```bash
~/PROYECTOS/Apps/Nexus_Lunar/docs/integraciones/rclone/instalar.sh
```

Qué hace:
1. Crea `AsistentePersonal` en tu Drive (si no existe) y `~/AsistentePersonal` en tu computadora.
2. Hace la primera sincronización completa.
3. Instala un temporizador de tu usuario (no del sistema, no pide contraseña) que sincroniza:
   - **una vez por hora**;
   - **a las 05:40**, justo después de que Nexus publica el plan del día (05:30);
   - **los sábados a las 21:15**, después del borrador de la semana (21:00);
   - **3 minutos después de encender** la computadora. Si estaba apagada a la hora de una sincronización, corre al encenderla.

**Consumo:** cada sincronización compara una carpeta pequeña con Drive y termina en segundos. Corre con prioridad baja, así que no la vas a notar.

## Paso 3. Decirle a Nexus dónde está la carpeta

En Nexus: **Ajustes → Puente con agentes → Carpeta del puente**, y escribe:

```
/home/dante/AsistentePersonal
```

Nexus crea solo sus subcarpetas (`AGemini/`, `AMuse/`, `NexusLunar/`) la primera vez.

## Comandos útiles

Sincronizar ahora mismo, sin esperar al temporizador:

```bash
systemctl --user start nexus-drive-sync.service
```

Ver cuándo toca la próxima sincronización:

```bash
systemctl --user list-timers nexus-drive-sync.timer
```

Ver el registro de la sincronización (solo anota avisos y errores):

```bash
tail -n 30 ~/.cache/nexus-drive-sync.log
```

Apagar la sincronización automática:

```bash
systemctl --user disable --now nexus-drive-sync.timer
```

## Si algo falla

- **"Bisync aborted" o "must run --resync":** pasa si se interrumpió una sincronización. Corre una vez:
  ```bash
  rclone bisync gdrive:AsistentePersonal ~/AsistentePersonal --resync --create-empty-src-dirs --drive-skip-gdocs
  ```
- **Conflicto:** si el mismo archivo cambió en los dos lados, gana el más nuevo y el otro se guarda con la palabra `conflict` y un número en el nombre. Nexus ignora esos archivos.
- **Token vencido:** corre `rclone config reconnect gdrive:`.

## Horarios y entregas

Para que Gemini o Muse te entreguen el plan a una hora fija (por ejemplo, a las 06:30):
1. Nexus publica los planes el sábado, el día 15 y el último día del mes a las 23:00 (y al aprobar). Si la computadora está apagada, se publican al encenderla.
2. rclone los sube en la siguiente sincronización (cada hora).
3. El agente los lee de `AsistentePersonal/NexusLunar/planes/` a la hora que le pidas.

Los planes del día de toda la semana ya están arriba desde el sábado por la noche.

## Planes vencidos

Un plan se queda en tu computadora y en Drive mientras está vigente y un día más. Después Nexus lo mueve a `NexusLunar-Historial/planes/`, una carpeta que solo está en Drive (rclone la crea sola):

| Plan | Cuándo se mueve |
|---|---|
| Semanal y los 7 diarios de esa semana | El lunes siguiente |
| Quincenal | El día 17 y el día 2 |
| Mensual | El día 2 del mes siguiente |

- Sin internet el archivo no se mueve; se reintenta cada 15 minutos.
- Si hay muchos atrasados salen por tandas (una por hora), porque la sincronización se detiene si de golpe se borra la mitad de la carpeta.

## Respaldo semanal a Drive

Es aparte de la carpeta `AsistentePersonal` y viene encendido; se apaga en **Ajustes → Respaldos → Respaldo semanal a Drive**.

- **No tienes que crear ninguna carpeta:** rclone crea `NexusLunar-Respaldos` en tu Drive la primera vez que sube algo.
- **Debe quedar fuera de `AsistentePersonal`.** Esa carpeta se sincroniza en los dos sentidos: Drive bajaría los respaldos a tu computadora, y al borrar la copia local también se borraría de Drive. Nexus no acepta un destino dentro de `AsistentePersonal`.
- **Cuándo:** cada vez que apruebas una semana. El servidor lo revisa cada 15 minutos.
- **Qué incluye:** la base completa: planes mensual, quincenal, semanal y diarios, historial, bitácora y bibliotecas. No hace falta otro respaldo de los planes.
- **Sin internet:** el archivo espera en `data/respaldo-pendiente/` (uno solo; el siguiente lo reemplaza) y se vuelve a intentar cada 15 minutos.
- **Usa el mismo remoto `gdrive`** que configuraste en el paso 1. Si tu remoto tiene otro nombre, cámbialo en la tarjeta (por ejemplo `midrive:NexusLunar-Respaldos`).

Para ver tus respaldos en Drive desde la terminal:

```bash
rclone ls gdrive:NexusLunar-Respaldos
```
