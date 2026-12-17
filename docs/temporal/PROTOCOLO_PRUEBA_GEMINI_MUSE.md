# Protocolo corto: probar Gemini y Muse con Drive de verdad

Lo haces tú, con datos ficticios, cuando tengas 20 minutos. No hace falta nada más que Drive ya configurado. Los formatos y los errores comunes están en `docs/integraciones/INSTRUCCIONES_AGENTES.md`.

**Antes:** abre Nexus con Demo 40 (los datos ficticios de hoy). Pega a cada IA las instrucciones de su guía (`INSTRUCCIONES_AGENTES.md` para Gemini, `FORMATO_MUSE.md` para Muse).

**Prueba 1 · una captura (cada IA):** dile «anota que gasté 85 en el súper hoy» y que te deje el archivo en su carpeta de capturas. Espera 1–2 minutos. En Nexus, en Inicio o en la bitácora, debe aparecer el gasto. En la carpeta `NexusLunar/acuses/` debe haber un acuse que diga «aplicado».

**Prueba 2 · un error a propósito:** pídele lo mismo pero con el monto «85,5» (con coma). Debe llegar un acuse «rechazado» con el motivo, y no debe escribirse nada.

**Prueba 3 · un archivo mal nombrado:** guarda un archivo `.txt` en la carpeta de capturas. Debe llegar un acuse que diga que no termina en `.json`.

**Prueba 4 · el mismo archivo dos veces:** súbelo otra vez. No debe duplicar el gasto.

**Prueba 5 · el real del día (solo Muse):** que te deje el archivo de «real-diario» con tu peso y tu ánimo. Debe verse en Cierre del día.

**Qué me cuentas:** de cada prueba, «pasó» o «no pasó» y, si no pasó, el texto del acuse. Con eso ajusto el formato o las instrucciones.
