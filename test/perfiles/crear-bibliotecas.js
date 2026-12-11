import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(root, '..');
const profiles = JSON.parse(fs.readFileSync(path.join(root, 'perfiles.json'), 'utf8'));
const sourceDir = path.join(repoRoot, 'conocimiento-demo');
const jsonFiles = fs.readdirSync(sourceDir).filter((f) => f.endsWith('.json')).sort();

function annotatePieces(doc) {
  for (const list of Object.values(doc)) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      if (!item || typeof item !== 'object' || typeof item.id !== 'string' || !item.tipo) continue;
      item.estado = 'por_verificar';
      item.confianza = 'ficticio';
      item.fuente = 'fuente.ficticio_demo';
    }
  }
}

for (const profile of profiles) {
  const profileDir = path.join(root, profile.slug);
  const libraryDir = path.join(profileDir, 'bibliotecas');
  const invalidDir = path.join(profileDir, 'casos-invalidos');
  fs.mkdirSync(libraryDir, { recursive: true });
  fs.mkdirSync(invalidDir, { recursive: true });

  const docs = new Map();
  for (const file of jsonFiles) {
    const doc = JSON.parse(fs.readFileSync(path.join(sourceDir, file), 'utf8'));
    doc.nota = `${doc.nota ?? ''} Perfil de prueba: ${profile.nombre}. Datos inventados; no usar como referencia real.`.trim();
    annotatePieces(doc);
    docs.set(file, doc);
  }

  const nutrition = docs.get('nutricion.json');
  const foodId = `alimento.${profile.slug.replaceAll('-', '_')}_sin_precio`;
  nutrition.alimentos.push({
    id: foodId,
    tipo: 'alimento',
    nombre: `Alimento ficticio sin precio (${profile.slug})`,
    version: 1,
    estado: 'por_verificar',
    fuente: 'fuente.ficticio_demo',
    confianza: 'ficticio',
    region: 'MX',
    por: '100_g',
    aporta: { energia_kcal: 80, proteina_g: 4, carbohidratos_g: 14, grasa_g: 1, fibra_g: 3 },
    gramos_por_pieza: null,
    dias_refrigerador: 5,
    etiquetas: ['prueba_sin_precio'],
    notas: 'El costo debe mostrarse como Sin datos; no aparece en las recetas.'
  });
  const noPriceRecipeId = `receta.${profile.slug.replaceAll('-', '_')}_colacion_sin_precio`;
  nutrition.recetas.push({
    id: noPriceRecipeId,
    tipo: 'receta',
    nombre: 'Colación ficticia con ingrediente sin precio',
    version: 1,
    estado: 'por_verificar',
    fuente: 'fuente.ficticio_demo',
    confianza: 'ficticio',
    region: 'MX',
    momento: ['colacion_tarde'],
    porciones: 1,
    porcion_escalable: { min: 0.75, max: 1.5 },
    ingredientes: [
      { alimento: foodId, g: 100 },
      { alimento: 'alimento.huevo_entero', g: 50 },
      { alimento: 'alimento.tortilla_maiz', g: 30 }
    ],
    consume: { tiempo_min: { activo: 5, pasivo: 0 } },
    dias_refrigerador: 2,
    apta_preparar_domingo: false,
    etiquetas: ['prueba_sin_precio']
  });
  const exercise = docs.get('ejercicio.json');
  exercise.ejercicios.push({
    id: `ejercicio.${profile.slug.replaceAll('-', '_')}_movilidad_sin_equipo`,
    tipo: 'ejercicio',
    nombre: 'Movilidad básica sin equipo',
    version: 1,
    estado: 'por_verificar',
    fuente: 'fuente.ficticio_demo',
    confianza: 'ficticio',
    region: 'MX',
    patron: 'movilidad',
    musculos_principales: ['musculo.core'],
    musculos_complementarios: [],
    equipo: [],
    nivel: 'principiante',
    met: { valor: 2.2, fuente: 'fuente.ficticio_demo' },
    zonas_carga: { rodilla: 'baja', cadera: 'baja', espalda_baja: 'baja', hombro: 'baja', codo: 'baja', muneca: 'baja', tobillo: 'baja' },
    se_mide_en: ['minutos'],
    notas: `Prueba ficticia para ${profile.nombre}.`
  });

  if (profile.slug === '1-estudiante') {
    nutrition.alimentos.push({
      id: 'alimento.tofu_estudiantil', tipo: 'alimento', nombre: 'Tofu económico ficticio', version: 1,
      estado: 'por_verificar', fuente: 'fuente.ficticio_demo', confianza: 'ficticio', region: 'MX', por: '100_g',
      aporta: { energia_kcal: 120, proteina_g: 13, carbohidratos_g: 2, grasa_g: 7, fibra_g: 1 },
      precio_referencia: { dinero_centavos_por_kg: 6500, fuente: 'fuente.ficticio_demo' },
      gramos_por_pieza: null, dias_refrigerador: 4, etiquetas: ['proteina_vegetal', 'vegetariano']
    });
    nutrition.recetas.push({
      id: 'receta.tofu_arroz_estudiantil', tipo: 'receta', nombre: 'Tofu con arroz económico', version: 1,
      estado: 'por_verificar', fuente: 'fuente.ficticio_demo', confianza: 'ficticio', region: 'MX',
      momento: ['comida'], porciones: 1, porcion_escalable: { min: 0.75, max: 1.5 },
      ingredientes: [
        { alimento: 'alimento.tofu_estudiantil', g: 120 },
        { alimento: 'alimento.arroz_blanco_crudo', g: 55 },
        { alimento: 'alimento.jitomate', g: 100 }
      ],
      consume: { tiempo_min: { activo: 15, pasivo: 10 } }, dias_refrigerador: 2, apta_preparar_domingo: true,
      etiquetas: ['vegetariana', 'bajo_costo']
    });
    nutrition.semanas[0].dias_tipo.A.colacion_tarde = noPriceRecipeId;
    nutrition.semanas[0].nota += ' Un día A usa una colación con precio desconocido para comprobar el aviso Sin datos.';
  }

  for (const [file, doc] of docs) {
    fs.writeFileSync(path.join(libraryDir, file), `${JSON.stringify(doc, null, 2)}\n`);
    fs.writeFileSync(path.join(invalidDir, file), `${JSON.stringify(doc, null, 2)}\n`);
  }

  const broken = structuredClone(nutrition.recetas[0]);
  broken.id = `receta.${profile.slug.replaceAll('-', '_')}_ingrediente_inexistente`;
  broken.nombre = 'Receta ficticia con ingrediente que falta';
  broken.ingredientes[0] = { alimento: `alimento.inexistente_${profile.slug.replaceAll('-', '_')}`, g: 100 };
  const invalidDoc = {
    id: `biblioteca.invalid_${profile.slug.replaceAll('-', '_')}`,
    version: 1,
    nota: 'Fixture deliberadamente inválido; se valida por separado y nunca se carga.',
    alimentos: [],
    recetas: [broken]
  };
  fs.writeFileSync(path.join(invalidDir, 'receta-ingrediente-inexistente.json'), `${JSON.stringify(invalidDoc, null, 2)}\n`);
}

console.log(`Bibliotecas ficticias creadas: ${profiles.length} perfiles, ${jsonFiles.length} archivos por perfil.`);
