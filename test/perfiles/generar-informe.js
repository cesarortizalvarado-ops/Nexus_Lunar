import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const profiles = JSON.parse(fs.readFileSync(path.join(root, 'perfiles.json'), 'utf8'));
const severityRank = { grave: 0, media: 1, menor: 2 };
const allFindings = [];
const rows = [];

for (const profile of profiles) {
  const dir = path.join(root, profile.slug);
  const rulesPath = path.join(dir, 'reglas.json');
  const rulesByWeek = fs.existsSync(rulesPath) ? JSON.parse(fs.readFileSync(rulesPath, 'utf8')) : [];
  const localFindingsPath = path.join(dir, 'hallazgos.json');
  const localFindings = fs.existsSync(localFindingsPath) ? JSON.parse(fs.readFileSync(localFindingsPath, 'utf8')) : [];
  allFindings.push(...localFindings.map((h) => ({ ...h, _perfil: profile.slug })));
  const allRules = rulesByWeek.flatMap((w) => w.reglas ?? []);
  rows.push({
    slug: profile.slug,
    weeks: rulesByWeek.length,
    passed: allRules.filter((r) => r.ok).length,
    failed: allRules.filter((r) => !r.ok).length,
    findings: localFindings.length,
  });
}

allFindings.sort((a, b) => severityRank[a.severidad] - severityRank[b.severidad] || a.perfil.localeCompare(b.perfil) || a.regla.localeCompare(b.regla));
const reportFindings = allFindings.map((h, i) => {
  const { _perfil, ...rest } = h;
  return { ...rest, id: `P-${String(i + 1).padStart(3, '0')}` };
});
fs.writeFileSync(path.join(root, 'hallazgos.json'), `${JSON.stringify(reportFindings, null, 2)}\n`);

const countByRule = new Map();
for (const f of reportFindings) {
  const row = countByRule.get(f.regla) ?? { count: 0, profiles: new Set() };
  row.count += 1;
  row.profiles.add(f.perfil);
  countByRule.set(f.regla, row);
}

const totalPassed = rows.reduce((s, x) => s + x.passed, 0);
const totalFailed = rows.reduce((s, x) => s + x.failed, 0);
const top = [];
const topPairs = new Set();
for (const finding of reportFindings) {
  if (top.length >= 10) break;
  const key = `${finding.perfil}:${finding.regla}`;
  if (topPairs.has(key)) continue;
  topPairs.add(key);
  top.push(finding);
}
const out = [
  '# Informe de prueba de perfiles ficticios',
  '',
  '## Resumen',
  '',
  'Se generaron seis semanas por perfil: cuatro semanas de historia (1–28 de marzo de 2026) y dos ciclos completos de borrador, edición, aprobación, mañana y cierre nocturno (29 de marzo–11 de abril). Cada borrador completo se guarda en `semanas/<AAAA-MM-DD>.json`.',
  '',
  `**Resultado consolidado:** ${profiles.length} perfiles · ${rows.reduce((s, x) => s + x.weeks, 0)} borradores · ${totalPassed} reglas aprobadas · ${totalFailed} fallidas · ${reportFindings.length} hallazgos reproducibles.`,
  '',
  '## Perfiles',
  '',
  '| Perfil | Semanas | Reglas aprobadas | Reglas fallidas | Hallazgos |',
  '|---|---:|---:|---:|---:|',
  ...rows.map((r) => `| ${r.slug} | ${r.weeks} | ${r.passed} | ${r.failed} | ${r.findings} |`),
  '',
  '## Hallazgos más graves',
  '',
  ...(top.length ? top.map((h) => `- **${h.id} · ${h.severidad} · ${h.perfil} · ${h.regla}:** ${h.titulo} ${h.obtenido} Evidencia: \`${h.evidencia}\`.`) : ['No se observaron reglas fallidas en las semanas guardadas.']),
  '',
  '## Patrones repetidos',
  '',
  ...(countByRule.size ? [...countByRule.entries()].sort((a, b) => b[1].profiles.size - a[1].profiles.size || a[0].localeCompare(b[0])).map(([rule, x]) => `- **${rule}:** ${x.count} observaciones en ${x.profiles.size} ${x.profiles.size === 1 ? 'perfil' : 'perfiles'} (${[...x.profiles].join(', ')}).`) : ['No se repitieron fallas entre perfiles.']),
  '',
  '## Qué no se pudo probar y por qué',
  '',
  '- La línea base del repositorio (`npm test`, antes de crear esta carpeta) terminó con **42 de 73 archivos aprobados y 31 fallidos**; la repetición final dio el mismo resultado. La documentación declara 282 pruebas. El resumen de Node mostró `test failed` para esos archivos, incluso al aislar uno, sin exponer el error interno. No se atribuyen esas fallas a la auditoría porque no se modificó código del producto.',
  '- Las cifras de bibliotecas, perfiles, sueño, estado de ánimo, presión, glucosa, alergias e ingresos son inventadas. Esta entrega prueba el tratamiento de datos y la agenda; no valida valores clínicos ni recomendaciones.',
  '- Los casos de receta con ingrediente inexistente están en `casos-invalidos/` y se validan aparte. Su rechazo es esperado; no se carga a ninguna base.',
  '',
  '## Sugerencias de mejora',
  '',
  '- Revisar las 31 fallas de la línea base y hacer que el ejecutor informe la primera aserción fallida en vez de resumirla como `test failed`.',
  '- Atender las fallas de agenda o nutrición registradas en `hallazgos.json`, empezando por las severidades graves.',
  '- Añadir casos de regresión pequeños para cada patrón que aparezca en más de un perfil.',
  '',
  '## Métricas',
  '',
  'Cada `metricas.json` por perfil guarda el porcentaje de tiempo despierto ocupado, el número de pendientes sin espacio y la diferencia conocida entre la compra y el presupuesto de comida. Una diferencia nula indica que el plan no tuvo datos suficientes para calcular ese valor.',
  ''
];
fs.writeFileSync(path.join(root, 'INFORME.md'), `${out.join('\n')}\n`);
console.log(`Informe creado: ${reportFindings.length} hallazgos, ${totalPassed} reglas OK y ${totalFailed} fallas.`);
