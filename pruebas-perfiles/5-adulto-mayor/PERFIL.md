# Adulto mayor ficticio de 68 años

**Escenario ficticio:** Hipertensión y diabetes como condiciones ficticias de prueba, controles clínicos y alergia a lácteos.

## Casos incluidos

- 68 años
- condiciones clínicas ficticias
- alergia a lácteos
- Biblioteca separada y etiquetada como ficticia; alimento sin precio y ejercicio sin equipo.
- Historia del 1 al 28 de marzo de 2026, seguida por borradores y ciclos completos del 29 de marzo al 11 de abril de 2026.
- Los registros, horarios, nombres y cantidades son inventados; no son datos ni recomendaciones de personas reales.

## Reproducir

Desde la raíz del repositorio:

```bash
npm run conocimiento:validar -- pruebas-perfiles/5-adulto-mayor/bibliotecas
NEXUS_LUNAR_DATA_DIR=pruebas-perfiles/5-adulto-mayor/datos NEXUS_LUNAR_BACKUP_DIR=pruebas-perfiles/5-adulto-mayor/respaldos npm run conocimiento:cargar -- pruebas-perfiles/5-adulto-mayor/bibliotecas
node pruebas-perfiles/5-adulto-mayor/sembrar.js --reuse
```

El script de siembra usa solo operaciones del núcleo y reinicia exclusivamente la carpeta `datos/` de este perfil si se ejecuta sin `--reuse`. La carpeta `datos/` y `respaldos/` se mantienen fuera de Git; los borradores y resultados JSON sí quedan versionados.
