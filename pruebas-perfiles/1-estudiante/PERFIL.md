# Estudiante universitaria de 20 años

**Escenario ficticio:** Clases con horario variable, trabajo ocasional, presupuesto muy bajo y dieta vegetariana ficticia.

## Casos incluidos

- vegetariana
- poco dinero
- cinco domingos en marzo
- Biblioteca separada y etiquetada como ficticia; alimento sin precio y ejercicio sin equipo.
- Historia del 1 al 28 de marzo de 2026, seguida por borradores y ciclos completos del 29 de marzo al 11 de abril de 2026.
- Los registros, horarios, nombres y cantidades son inventados; no son datos ni recomendaciones de personas reales.

## Reproducir

Desde la raíz del repositorio:

```bash
npm run conocimiento:validar -- pruebas-perfiles/1-estudiante/bibliotecas
NEXUS_LUNAR_DATA_DIR=pruebas-perfiles/1-estudiante/datos NEXUS_LUNAR_BACKUP_DIR=pruebas-perfiles/1-estudiante/respaldos npm run conocimiento:cargar -- pruebas-perfiles/1-estudiante/bibliotecas
node pruebas-perfiles/1-estudiante/sembrar.js --reuse
```

El script de siembra usa solo operaciones del núcleo y reinicia exclusivamente la carpeta `datos/` de este perfil si se ejecuta sin `--reuse`. La carpeta `datos/` y `respaldos/` se mantienen fuera de Git; los borradores y resultados JSON sí quedan versionados.
