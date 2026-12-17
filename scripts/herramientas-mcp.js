// Genera docs/integraciones/HERRAMIENTAS_MCP.md desde el código, para revisar qué puede hacer la IA.
// Uso: node scripts/herramientas-mcp.js
import fs from 'node:fs';
import { createNexusMcpServer } from '../src/integration/mcp/nexus-mcp-server.js';

const MODOS = { READ_ONLY: 'Lee', AGENTIC_WRITE: 'Escribe (bitácora y deshacer)', PROPOSAL_ONLY: 'Propone; tú aceptas', SIGNAL_INGESTION: 'Recibe avisos de otra app' };
const tools = createNexusMcpServer({ core: { executeOperationAsync() {} } }).listTools();
const fila = (t) => `| \`${t.name}\` | ${MODOS[t.annotations.nexusMode] ?? t.annotations.nexusMode} | ${t.annotations.nexusMode === 'AGENTIC_WRITE' ? t.annotations.nexusArea ?? 'general' : '—'} | ${t.description.split(/(?<=\.)\s/)[0].replace(/\|/g, '/')} |`;

fs.writeFileSync('docs/integraciones/HERRAMIENTAS_MCP.md', `# Herramientas MCP de Nexus y sus permisos

Generado con \`node scripts/herramientas-mcp.js\` (${tools.length} herramientas). No editar a mano.

## Conexión de Werewolf Atrium

- Socket de Linux \`$XDG_RUNTIME_DIR/nexus-lunar/mcp.sock\` (solo tu usuario; sin red, URL ni token). Existe mientras Nexus está abierto.
- \`POST /mcp\` con JSON-RPC del MCP. Si Nexus está cerrado, Atrium avisa con un error: no usar \`npm run mcp\`, que abre otro motor.
- Cada \`tools/call\` lleva \`params._meta.nexus\`: \`{app: "werewolf-atrium", conversacion, origen: "pedido" | "inferido", peticion, modelo?, permiso?: "lectura" | "escritura"}\`.
- \`inferido\` solo puede escribir con \`nexus_infer\`. Aprobar la semana exige \`pedido\`.
- \`nexus/actions\` lista lo que hizo Atrium y \`nexus/undo {actionId}\` lo deshace (solo lo suyo).
- **Pedir confirmación (Finanzas, desde 2026-12-17):** una escritura de un área en «pedir confirmación» no se ejecuta: la respuesta es \`{executed: false, pendiente: true, confirmacionId, mensaje, vence}\` (no es un error) y en Nexus queda un aviso visible hasta que el usuario lo confirme o cancele (o venza a los 7 días). Al confirmar se ejecuta con su bitácora y deshacer, atribuida a la conversación original. \`nexus_leave_pending\` deja una duda pendiente (con o sin acción); \`nexus_resolve_confirmation {id, confirm}\` resuelve un aviso solo con la respuesta del usuario; \`nexus_list_pending_confirmations\` los lista.
- \`nexus/clock\` (y el resultado de \`initialize\`, en \`result.nexus\`) devuelve la fecha y hora locales de Nexus y su zona horaria: \`{hoy, hora_local, zona_horaria, ahora_utc}\`. Atrium abre su conversación diaria con \`hoy\`.
- Nexus calcula sin IA el resumen de la mañana (\`nexus_morning_brief\`) y la lectura de tickets que ya llegan como texto. La IA no arma el plan semanal: edita el borrador que arma el motor. \`nexus_week_approve\` no pide ninguna frase y exige \`origen: "pedido"\` con la petición del usuario; sin aprobación, Nexus sella el sábado a las 23:00.

## Cómo auditar

- **Permisos:** Ajustes → Permisos y Bitácora. Por área: solo lectura, con confirmación, o automático con deshacer. Los tres niveles permiten leer. Vale lo más estricto entre eso y el \`permiso\` que declare Atrium.
- **Lo que hizo la IA:** la Bitácora; lo de Atrium dice "Atrium · pediste: «…»".
- **No existe herramienta** para borrar definitivamente, restaurar, purgar, respaldar, importar archivos o bibliotecas, agregar fichas ni cambiar permisos. Una prueba lo vigila.

## Herramientas

| Herramienta | Qué hace | Área del permiso | Para qué |
|---|---|---|---|
${tools.map(fila).join('\n')}
`);
console.log(`${tools.length} herramientas`);
