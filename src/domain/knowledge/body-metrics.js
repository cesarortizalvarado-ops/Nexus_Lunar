// C2 (síntesis de expertos §6, Salud física): IMC con su clasificación OMS y
// ritmo de cambio de peso con fecha meta. Pura y con casos de prueba.
//
// - IMC = peso (kg) / estatura (m)². Clases OMS: < 18.5 bajo peso; 18.5–24.9
//   normal; 25–29.9 sobrepeso; 30–34.9 obesidad I; 35–39.9 obesidad II; ≥ 40
//   obesidad III. Es una referencia de población, no un diagnóstico.
// - Ritmo máximo recomendado: bajar hasta 1 % del peso por semana; subir hasta
//   0.5 % por semana. 1 kg de tejido ≈ 7700 kcal (aproximación de uso común).

export const BODY_RULES = Object.freeze({ bajarMaxPctSemana: 1, subirMaxPctSemana: 0.5, kcalPorKg: 7700 });

const OMS = [
  [18.5, 'bajo peso'],
  [25, 'normal'],
  [30, 'sobrepeso'],
  [35, 'obesidad grado I'],
  [40, 'obesidad grado II'],
  [Infinity, 'obesidad grado III'],
];

export function imc(pesoKg, estaturaCm) {
  const p = Number(pesoKg);
  const e = Number(estaturaCm) / 100;
  if (!(p > 0) || !(e > 0)) return null;
  const valor = Math.round((p / (e * e)) * 10) / 10;
  const clase = OMS.find(([lim]) => valor < lim)[1];
  return { valor, clase, fuente: 'OMS' };
}

const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
const addDays = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const r1 = (x) => Math.round(x * 10) / 10;

/**
 * Ajusta el balance diario del objetivo (negativo = déficit) al ritmo máximo y,
 * si hay peso meta, a la fecha meta. Devuelve { balance, avisos, ritmo }.
 */
export function paceBalance({ balance, pesoKg, metaKg = null, fechaMeta = null, hoy, rules = BODY_RULES }) {
  const avisos = [];
  const peso = Number(pesoKg);
  if (!(peso > 0) || typeof balance !== 'number') return { balance, avisos, ritmo: null };
  const maxDeficit = (peso * rules.bajarMaxPctSemana / 100) * rules.kcalPorKg / 7;
  const maxSuperavit = (peso * rules.subirMaxPctSemana / 100) * rules.kcalPorKg / 7;
  let b = balance;
  const meta = Number(metaKg);
  if (meta > 0) {
    const falta = meta - peso;
    if ((b < 0 && falta >= 0) || (b > 0 && falta <= 0)) {
      avisos.push(`Ya llegaste a tu peso meta (${meta} kg; hoy ${r1(peso)} kg): el plan pasa a mantenimiento. Cambia tu meta si quieres seguir.`);
      return { balance: 0, avisos, ritmo: { kg_semana: 0 } };
    }
    if (fechaMeta && hoy && fechaMeta > hoy) {
      const dias = daysBetween(hoy, fechaMeta);
      const necesario = (falta * rules.kcalPorKg) / dias; // kcal por día (negativo = déficit)
      b = necesario;
    }
  }
  const tope = b < 0 ? -maxDeficit : maxSuperavit;
  if (Math.abs(b) > Math.abs(tope)) {
    const kgSem = r1((Math.abs(b) * 7) / rules.kcalPorKg);
    const kgTope = r1((Math.abs(tope) * 7) / rules.kcalPorKg);
    if (meta > 0 && fechaMeta) {
      const diasReal = Math.ceil(Math.abs(meta - peso) * rules.kcalPorKg / Math.abs(tope));
      avisos.push(`Para llegar a ${meta} kg el ${fechaMeta} tendrías que ${b < 0 ? 'bajar' : 'subir'} ${kgSem} kg por semana; lo recomendado es hasta ${kgTope} kg (${b < 0 ? rules.bajarMaxPctSemana : rules.subirMaxPctSemana} % de tu peso). Con ese ritmo llegarías cerca del ${addDays(hoy, diasReal)}.`);
    } else {
      avisos.push(`El ${b < 0 ? 'déficit' : 'superávit'} de tu objetivo (${Math.round(Math.abs(b))} kcal/día) pasa del ritmo recomendado (${kgTope} kg por semana); se limitó a ${Math.round(Math.abs(tope))} kcal/día.`);
    }
    b = tope;
  }
  return { balance: b, avisos, ritmo: { kg_semana: r1((b * 7) / rules.kcalPorKg) } };
}
