# Persona sobrecargada

**Escenario ficticio:** Trabajo fijo, muchas tareas y hábitos, baja calidad de sueño, y diez días sin registrar durante la historia.

## Casos incluidos

- más pendientes que horas
- semana de alivio
- 10 días sin registro
- pago el día 31
- Biblioteca separada y etiquetada como ficticia; alimento sin precio y ejercicio sin equipo.
- Ventana deliberada sin registros: 2026-03-05 a 2026-03-14 (10 días).
- Historia del 1 al 28 de marzo de 2026, seguida por borradores y ciclos completos del 29 de marzo al 11 de abril de 2026.
- Los registros, horarios, nombres y cantidades son inventados; no son datos ni recomendaciones de personas reales.

## Reproducir

Desde la raíz del repositorio:

```bash
npm run conocimiento:validar -- pruebas-perfiles/8-sobrecargado/bibliotecas
NEXUS_LUNAR_DATA_DIR=pruebas-perfiles/8-sobrecargado/datos NEXUS_LUNAR_BACKUP_DIR=pruebas-perfiles/8-sobrecargado/respaldos npm run conocimiento:cargar -- pruebas-perfiles/8-sobrecargado/bibliotecas
node pruebas-perfiles/8-sobrecargado/sembrar.js --reuse
```

El script de siembra usa solo operaciones del núcleo y reinicia exclusivamente la carpeta `datos/` de este perfil si se ejecuta sin `--reuse`. La carpeta `datos/` y `respaldos/` se mantienen fuera de Git; los borradores y resultados JSON sí quedan versionados.
