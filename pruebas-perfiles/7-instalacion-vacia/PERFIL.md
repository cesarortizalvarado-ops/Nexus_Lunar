# Instalación nueva casi vacía

**Escenario ficticio:** Sin perfil corporal, horarios, metas ni biblioteca personal. Comprueba que el borrador explique los datos faltantes.

## Casos incluidos

- sin perfil
- sin compromisos
- faltantes visibles
- ejercicio sin equipo
- Biblioteca separada y etiquetada como ficticia; alimento sin precio y ejercicio sin equipo.
- Historia del 1 al 28 de marzo de 2026, seguida por borradores y ciclos completos del 29 de marzo al 11 de abril de 2026.
- Los registros, horarios, nombres y cantidades son inventados; no son datos ni recomendaciones de personas reales.

## Reproducir

Desde la raíz del repositorio:

```bash
npm run conocimiento:validar -- pruebas-perfiles/7-instalacion-vacia/bibliotecas
NEXUS_LUNAR_DATA_DIR=pruebas-perfiles/7-instalacion-vacia/datos NEXUS_LUNAR_BACKUP_DIR=pruebas-perfiles/7-instalacion-vacia/respaldos npm run conocimiento:cargar -- pruebas-perfiles/7-instalacion-vacia/bibliotecas
node pruebas-perfiles/7-instalacion-vacia/sembrar.js --reuse
```

El script de siembra usa solo operaciones del núcleo y reinicia exclusivamente la carpeta `datos/` de este perfil si se ejecuta sin `--reuse`. La carpeta `datos/` y `respaldos/` se mantienen fuera de Git; los borradores y resultados JSON sí quedan versionados.
