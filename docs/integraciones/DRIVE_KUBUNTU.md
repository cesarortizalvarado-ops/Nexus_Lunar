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

> **Antes de abril de 2027 conviene usar tu propia llave de Google.** Si dejas `client_id` vacío, rclone usa una llave compartida con todos sus usuarios y Google la limita; a partir del 2027-04-01 puede dejar de funcionar. **No cambia nada dentro de Nexus**: sigues usando `gdrive`. Solo cambia con qué llave habla rclone con Google. Pasos en la sección «Llave propia de Google» al final de esta guía.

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

## Carpetas que solo están en Drive

Dentro de `AsistentePersonal/NexusLunar/` hay dos carpetas que **no bajan a tu computadora** (las ignora `rclone/nexus-filtros.txt`). Si cambias los filtros, corre otra vez `instalar.sh`.

- **`PlanesVencidos/`:** dos días después de terminar, Nexus mueve ahí cada plan (semanal y diarios el lunes, quincenal el 17 y el 2, mensual el 2), y también lo que se acumula en `diferencias/`, `acuses/` y `procesados/`. Sin internet se reintenta cada 15 minutos; si hay muchos atrasados salen por tandas, una por hora.
- **`Respaldos/`:** la copia semanal de la base.

Si Nexus no encuentra el filtro instalado, no mueve nada y lo dice.

## Respaldo semanal a Drive

Viene encendido; se apaga en **Ajustes → Respaldos → Respaldo semanal a Drive**.

- **No tienes que crear ninguna carpeta:** rclone la crea la primera vez que sube algo.
- **Cuándo:** cada vez que apruebas una semana. El servidor lo revisa cada 15 minutos.
- **Qué incluye:** la base completa: planes mensual, quincenal, semanal y diarios, historial, bitácora y bibliotecas. No hace falta otro respaldo de los planes.
- **Sin internet:** el archivo espera en `data/respaldo-pendiente/` (uno solo; el siguiente lo reemplaza) y se vuelve a intentar cada 15 minutos.
- **Usa el mismo remoto `gdrive`** que configuraste en el paso 1. Si tu remoto tiene otro nombre, cámbialo en la tarjeta (por ejemplo `midrive:AsistentePersonal/NexusLunar/Respaldos`).

Para ver tus respaldos en Drive desde la terminal:

```bash
rclone ls gdrive:AsistentePersonal/NexusLunar/Respaldos
```

## Llave propia de Google (`client_id`)

**Qué es.** Para entrar a tu Drive, rclone necesita una «llave» de aplicación. Sin crear una, usa la de rclone, compartida por miles de personas. Con tu propia llave, el límite es solo tuyo y no depende de la de nadie más.

**Qué cambia.** Nada en Nexus, tus archivos ni la carpeta. Solo se vuelve a autorizar una vez. Es gratis y toma unos 5 minutos. No hace falta tarjeta.

1. Entra a <https://console.cloud.google.com> con tu cuenta de Google y crea un proyecto nuevo (por ejemplo, `rclone-nexus`).
2. En **APIs y servicios → Biblioteca**, busca **Google Drive API** y toca **Habilitar**.
3. En **APIs y servicios → Pantalla de consentimiento de OAuth**: tipo **Externo**, escribe un nombre de aplicación y tu correo. En **Usuarios de prueba**, agrega tu propio correo. Luego pulsa **Publicar aplicación** (si no, la autorización caduca a los 7 días).
4. En **Credenciales → Crear credenciales → ID de cliente de OAuth**: tipo **Aplicación de escritorio**. Google te muestra un **ID de cliente** y un **secreto**.
5. Vuelve a configurar el remoto con esos dos datos:

```bash
rclone config
```

Elige `e` (editar) el remoto `gdrive`, pega tu `client_id` y tu `client_secret`, deja lo demás igual y vuelve a autorizar en el navegador. Para comprobar:

```bash
rclone lsd gdrive:
```

No compartas el secreto con nadie; vive en `~/.config/rclone/rclone.conf`.
