# Registro Histórico de Modelos Evaluados — Nexus Lunar

Este registro conserva la línea base oficial de todos los modelos probados en **Nexus Lunar** para no repetir evaluaciones completas en el futuro y comparar únicamente **candidatos nuevos** mediante rondas *Versus* contra los campeones vigentes.

---

## 1. Configuración Activa del Router Multi-Modelo (12 GB VRAM)

Política consolidada tras las **Rondas 1 y 2 (`2026-12-09`)**: **`gemma4:12b` como modelo principal**, **`gemma4:e4b` en visión**, y **`qwen3-embedding:4b` como nuevo campeón de embeddings**:

| Rol en Router (`modelRouter`) | Modelo Asignado | Por qué ganó ese puesto |
|---|---|---|
| **`daily` (Copiloto Diario y Modelo Activo)** | `gemma4:12b` | `15/17` (`88.24%`), `0` errores críticos, `100%` español y **`100%` de consistencia en Etapa 3** (`A2: 3/3`, `A7: 3/3`, degradación 10 turnos `PASS`). |
| **`vision` (Bóveda de Tickets y OCR)** | `gemma4:e4b` | Misma exactitud perfecta que `gemma4:12b` en `B1` (`$324.80` exacto) y `B2`, pero **3.3× más rápido** (`10.0s` vs `33.4s`), sin errores críticos. |
| **`night_heavy` (Cola Nocturna / Revisión del Sábado)** | `gemma4:12b` | Superó ampliamente a `gpt-oss:20b` (`88.24%` vs `71.43%`), sin offloading a RAM y con `100%` consistencia. |
| **`embeddings` (Búsqueda Semántica / RAG)** | `qwen3-embedding:4b` | **Nuevo ganador en Ronda 2:** **`3/3` (`100%`, `3/3` TOP-1)** en español, margen semántico `Δ = 0.1225` (3× superior a `nomic-embed-text`), `12.02s` por lote (`4.93 GB` VRAM). |

---

## 2. Catálogo Histórico de Modelos Evaluados (22 modelos · Rondas 1 y 2 · `2026-12-09`)

Resultados obtenidos con [benchmark-models.js](file:///home/dante/PROYECTOS/Apps/Nexus_Lunar/scripts/benchmark-models.js) y guardados en [benchmark-results.json](file:///home/dante/PROYECTOS/Apps/Nexus_Lunar/data/benchmarks/benchmark-results.json):

### A. Modelos de Chat, Agéntico MCP y Visión (18 evaluados)

| # | Modelo | Tamaño | Aciertos | Críticos | Español | Frío | Mediana Caliente | Consistencia Etapa 3 | Estado en Nexus Lunar |
|---:|---|---:|---:|---:|---:|---:|---:|---|---|
| 1 | `gemma4:12b` | 7.47 GB | 15/17 (`88.24%`) | 0 | 100% | 57.6s | 16.0s | **100%** (Deg: OK) | **Campeón Activo (`daily`, `night_heavy`)** |
| 2 | `ministral-3:8b` | 5.61 GB | 15/17 (`88.24%`) | 0 | 100% | 23.9s | **5.2s** | 66.67% (Deg: OK) | **Reserva Rápida** (máxima velocidad en caliente; B1 OK) |
| 3 | `qwen3:8b` | 4.87 GB | 12/14 (`85.71%`) | 0 | 85.71% | 38.1s | 15.1s | 83.33% (Deg: OK) | Reserva (sin visión) |
| 4 | `gemma4:e4b` | 6.13 GB | 14/17 (`82.35%`) | 0 | 100% | 35.5s | 9.8s | — | **Especialista Activo (`vision`)** |
| 5 | `qwen3.5:9b` | 6.10 GB | 14/17 (`82.35%`) | 0 | 100% | 94.2s | 18.1s | — | Reserva multimodal (más lento que `gemma4`) |
| 6 | `qwen3-vl:8b` *(R2)* | 5.77 GB | 14/17 (`82.35%`) | **1** | 92.86% | 140.0s | 62.0s | — | Descartado como principal (fallo `B1` `$500` vs `$324.80`, muy lento) |
| 7 | `nemotron-3-nano:4b` | 2.64 GB | 10/14 (`71.43%`) | 0 | 92.86% | 47.5s | 8.9s | — | Reserva ultraligera (4B) |
| 8 | `qwen2.5:7b` | 4.36 GB | 10/14 (`71.43%`) | 0 | 100% | 18.5s | 3.7s | — | Reserva básica |
| 9 | `granite4.2:8b` | 4.98 GB | 10/14 (`71.43%`) | 0 | 92.86% | 90.6s | 42.9s | — | No recomendado (muy lento por *thinking* excesivo) |
| 10 | `gpt-oss:20b` | 12.85 GB | 10/14 (`71.43%`) | 0 | 85.71% | 103.9s | 39.2s | — | Desplazado por `gemma4:12b` (RAM offload) |
| 11 | `lfm2.5:8b` | 4.80 GB | 8/14 (`57.14%`) | 0 | 100% | 22.7s | 3.5s | — | Insuficiente en MCP |
| 12 | `llama3.1:8b` *(R2)* | 4.58 GB | 8/14 (`57.14%`) | 0 | 92.86% | 23.8s | 3.6s | — | Descartado en asistente (falla tools compuestos y fechas) |
| 13 | `mistral-nemo:12b` *(R2)* | 6.59 GB | 7/14 (`50.0%`) | 0 | 85.71% | 51.6s | 3.5s | — | Descartado en asistente (falla tool-calling MCP) |
| 14 | `phi4-mini:latest` *(R2)* | 2.32 GB | 6/14 (`42.86%`) | 0 | 57.14% | 36.1s | 2.3s | — | Descartado (bajo desempeño en español y tools) |
| 15 | `qwen2.5:3b` | 1.80 GB | 8/14 (`57.14%`) | **1** | 85.71% | 28.0s | 3.2s | — | Descartado (error crítico `A5`) |
| 16 | `qwen2.5-coder:7b` | 4.36 GB | 6/14 (`42.86%`) | **1** | 28.57% | 18.7s | 1.8s | — | Descartado para asistente (solo útil para código) |
| 17 | `deepseek-r1:7b` | 4.36 GB | 6/14 (`42.86%`) | **2** | 92.86% | 19.3s | 7.5s | — | Descartado (2 errores críticos) |
| 18 | `llama3.2-vision:11b` *(R2)* | 7.28 GB | 3/17 (`17.65%`) | 0 | 100% | — | — | — | **Eliminado de Ollama** (error runtime `unknown model architecture: 'mllama'`) |

### B. Modelos de Embeddings / RAG en Español (4 evaluados en Ronda 2)

| # | Modelo | Disco | VRAM usada | Aciertos | TOP-1 exacto | Margen semántico (Δ) | Latencia lote | Estado |
|---:|---|---:|---:|---:|---:|---:|---:|---|
| 1 | `qwen3-embedding:4b` *(R2)* | 2.33 GB | 4.93 GB | **3/3 (100%)** | **3 / 3** | **`0.1225`** | `12.02s` | **Campeón Activo (`embeddings`)** |
| 2 | `bge-m3:latest` *(R2)* | 1.08 GB | 0.64 GB | 3/3 (100%) | 3 / 3 | `0.1065` | `44.92s` | Segundo lugar (3.7× más lento) |
| 3 | `qwen3-embedding:0.6b` *(R2)* | 0.60 GB | 2.50 GB | 3/3 (100%) | 2 / 3 | `0.0730` | `6.95s` | Reserva ligera |
| 4 | `nomic-embed-text:latest` | 0.26 GB | 0.31 GB | 3/3 (100%) | 2 / 3 | `0.0405` | `3.67s` | Desplazado (reserva ultraligera) |

---

## 3. Cómo Correr Futuros "Versus" Sin Repetir Modelos

Cuando descargues un candidato nuevo tras una investigación especializada:

```bash
# Evaluar únicamente el modelo nuevo conservando los resultados históricos previos
npm run benchmark -- --models=nombre-del-modelo:tag
```
