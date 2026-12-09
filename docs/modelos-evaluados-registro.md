# Registro Histórico de Modelos Evaluados — Nexus Lunar

Este registro conserva la línea base oficial de todos los modelos probados en **Nexus Lunar** para no repetir evaluaciones completas en el futuro y comparar únicamente **candidatos nuevos** mediante rondas *Versus* contra los campeones vigentes.

---

## 1. Configuración Activa del Router Multi-Modelo (12 GB VRAM)

Política definida tras la Ronda 1 (`2026-12-09`): **`gemma4:12b` como modelo principal** en todas las áreas donde igualó o superó al resto, y **especialistas únicamente donde lo superaron en eficiencia/capacidad**:

| Rol en Router (`modelRouter`) | Modelo Asignado | Por qué ganó ese puesto |
|---|---|---|
| **`daily` (Copiloto Diario y Modelo Activo)** | `gemma4:12b` | `15/17` (`88.24%`), `0` errores críticos, `100%` español y **`100%` de consistencia en Etapa 3** (`A2: 3/3`, `A7: 3/3`, degradación 10 turnos `PASS`). |
| **`vision` (Bóveda de Tickets y OCR)** | `gemma4:e4b` | Misma exactitud perfecta que `gemma4:12b` en `B1` (`$324.80` exacto) y `B2`, pero **3.3× más rápido** (`10.0s` vs `33.4s`). |
| **`night_heavy` (Cola Nocturna / Revisión del Sábado)** | `gemma4:12b` | Superó ampliamente a `gpt-oss:20b` (`88.24%` vs `71.43%`, además de no sufrir *offloading* pesado a RAM ni fallar en `A5`/`A6`). |
| **`embeddings` (Búsqueda Semántica / RAG)** | `nomic-embed-text:latest` | `100%` de recuperación en top-3 (`C3-RAG`) consumiendo solo `0.31 GB` VRAM. |

---

## 2. Catálogo Histórico de Modelos Ya Evaluados (Ronda 1 · `2026-12-09`)

Resultados obtenidos con [benchmark-models.js](file:///home/dante/PROYECTOS/Apps/Nexus_Lunar/scripts/benchmark-models.js) y guardados en [benchmark-results.json](file:///home/dante/PROYECTOS/Apps/Nexus_Lunar/data/benchmarks/benchmark-results.json):

| # | Modelo | Tamaño | Aciertos | Errores Críticos | Español | Frío | Mediana Caliente | Consistencia Etapa 3 | Estado en Nexus Lunar |
|---:|---|---:|---:|---:|---:|---:|---:|---|---|
| 1 | `gemma4:12b` | 7.47 GB | 15/17 (`88.24%`) | 0 | 100% | 57.6s | 16.0s | **100%** (Deg: OK) | **Campeón Activo (`daily`, `night_heavy`)** |
| 2 | `ministral-3:8b` | 5.61 GB | 15/17 (`88.24%`) | 0 | 100% | 23.9s | **5.2s** | 66.67% (Deg: OK) | **Reserva Rápida** (muy veloz si priorizas velocidad sobre consistencia `A2`) |
| 3 | `qwen3:8b` | 4.87 GB | 12/14 (`85.71%`) | 0 | 85.71% | 38.1s | 15.1s | 83.33% (Deg: OK) | Reserva (sin visión; ocasional mezcla/pensamiento) |
| 4 | `gemma4:e4b` | 6.13 GB | 14/17 (`82.35%`) | 0 | 100% | 35.5s | 9.8s | — | **Especialista Activo (`vision`: 10.0s en B1)** |
| 5 | `qwen3.5:9b` | 6.10 GB | 14/17 (`82.35%`) | 0 | 100% | 94.2s | 18.1s | — | Reserva multimodal (más lento que `gemma4:12b` y `gemma4:e4b`) |
| 6 | `nemotron-3-nano:4b` | 2.64 GB | 10/14 (`71.43%`) | 0 | 92.86% | 47.5s | 8.9s | — | Reserva ultraligera (4B) |
| 7 | `qwen2.5:7b` | 4.36 GB | 10/14 (`71.43%`) | 0 | 100% | 18.5s | 3.7s | — | Reserva básica (falla decisiones multi-paso `A2`/`A7`) |
| 8 | `granite4.2:8b` | 4.98 GB | 10/14 (`71.43%`) | 0 | 92.86% | 90.6s | 42.9s | — | No recomendado como principal (muy lento por *thinking* excesivo; único en detectar `29/02/2027`) |
| 9 | `gpt-oss:20b` | 12.85 GB | 10/14 (`71.43%`) | 0 | 85.71% | 103.9s | 39.2s | — | Desplazado por `gemma4:12b` (offload a RAM, menor precisión en `A5`/`A6`) |
| 10 | `lfm2.5:8b` | 4.80 GB | 8/14 (`57.14%`) | 0 | 100% | 22.7s | 3.5s | — | Insuficiente en MCP |
| 11 | `qwen2.5:3b` | 1.80 GB | 8/14 (`57.14%`) | **1** | 85.71% | 28.0s | 3.2s | — | Descartado (error crítico en `A5`) |
| 12 | `qwen2.5-coder:7b` | 4.36 GB | 6/14 (`42.86%`) | **1** | 28.57% | 18.7s | 1.8s | — | Descartado para asistente personal (útil solo para código) |
| 13 | `deepseek-r1:7b` | 4.36 GB | 6/14 (`42.86%`) | **2** | 92.86% | 19.3s | 7.5s | — | Descartado (2 errores críticos, incluyendo falso éxito en `A10`) |
| 14 | `nomic-embed-text:latest` | 0.26 GB | 1/1 (`100%`) | 0 | N/A | 56.68s | — | — | **Especialista Activo (`embeddings` / RAG)** |

---

## 3. Cómo Correr Rondas "Versus" Sin Repetir Modelos

Cuando descargues un candidato nuevo en Ollama (ejemplo: `qwen3-vl:8b`):

```bash
# Evaluar únicamente el modelo nuevo (el runner conserva en JSON la base histórica de los 14 ya probados)
npm run benchmark -- --models=qwen3-vl:8b
```

---

## 4. Candidatos Nuevos ≤ 12B (0B–12B) Recomendados para Futuros Versus

| Candidato (`ollama pull`) | Tamaño aprox. | Contra qué ganador compite | Qué aportaría si gana |
|---|---|---|---|
| `qwen3-vl:8b` | ~5.0–6.0 GB | `gemma4:e4b` (`vision`) y `ministral-3:8b` (`daily`) | Visión + herramientas + contexto largo de 256K; muy fuerte leyendo documentos/tickets complejos y pantallas. |
| `mistral-nemo:12b` | ~7.1 GB | `gemma4:12b` (`daily` / `night_heavy`) | Modelo 12B colaborado por Mistral y NVIDIA con 128K de contexto, muy sólido en español y *tool-calling*. |
| `llama3.1:8b` | ~4.9 GB | `ministral-3:8b` / `gemma4:12b` (`daily`) | Referencia clásica de Meta en 8B con soporte maduro de herramientas en Ollama y baja latencia. |
| `phi4-mini` *(3.8B)* | ~2.5 GB | `nemotron-3-nano:4b` (tier ligero 0B–4B) | Razonamiento lógico/matemático compacto de Microsoft con soporte de funciones y 128K contexto. |
| `llama3.2-vision:11b` | ~7.9 GB | `gemma4:e4b` (`vision`) | Fuerte en OCR visual puro y facturas (útil compararlo solo para el puesto `vision`). |
| `bge-m3` *(567M)* | ~1.2 GB | `nomic-embed-text:latest` (`embeddings`) | Embeddings multilingües denso+disperso hasta 8K tokens; ideal si ves fallos semánticos en español. |
| `qwen3-embedding:0.6b` o `:4b` | ~0.6–2.5 GB | `nomic-embed-text:latest` (`embeddings`) | Soportan >100 idiomas y 32K de contexto (muy útiles si indexas bibliotecas extensas en español). |
