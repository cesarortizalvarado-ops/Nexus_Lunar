# Corredor amateur en preparación de maratón

**Escenario ficticio:** Mucho entrenamiento, equipo mínimo, molestias de rodilla y cambio de meta a mitad de la historia.

## Casos incluidos

- maratón
- sin equipo de gimnasio
- molestia de rodilla
- cambio de meta el 15 de marzo
- Biblioteca separada y etiquetada como ficticia; alimento sin precio y ejercicio sin equipo.
- Historia del 1 al 28 de marzo de 2026, seguida por borradores y ciclos completos del 29 de marzo al 11 de abril de 2026.
- Los registros, horarios, nombres y cantidades son inventados; no son datos ni recomendaciones de personas reales.

## Reproducir

Desde la raíz del repositorio:

```bash
npm run conocimiento:validar -- pruebas-perfiles/6-corredor-maraton/bibliotecas
NEXUS_LUNAR_DATA_DIR=pruebas-perfiles/6-corredor-maraton/datos NEXUS_LUNAR_BACKUP_DIR=pruebas-perfiles/6-corredor-maraton/respaldos npm run conocimiento:cargar -- pruebas-perfiles/6-corredor-maraton/bibliotecas
node pruebas-perfiles/6-corredor-maraton/sembrar.js --reuse
```

El script de siembra usa solo operaciones del núcleo y reinicia exclusivamente la carpeta `datos/` de este perfil si se ejecuta sin `--reuse`. La carpeta `datos/` y `respaldos/` se mantienen fuera de Git; los borradores y resultados JSON sí quedan versionados.
