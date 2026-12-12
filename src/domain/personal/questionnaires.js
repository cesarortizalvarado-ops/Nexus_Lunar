// Cuestionarios de salud mental (bloque D). Texto y respuestas tal como se
// publican en español; no se cambian. Solo se corrigieron dos erratas del
// WHO-5 ("semanos" y "descandado"). Nexus no diagnostica: da el puntaje y su
// rango de referencia.
//
// PHQ-9 y GAD-7: Spitzer, Williams, Kroenke y colegas (subvención de Pfizer);
// no requieren permiso para reproducirse. WHO-5: © OMS; traducción publicada
// por el Psychiatric Centre North Zealand.

const FRECUENCIA = Object.freeze([
  { valor: 0, texto: 'Ningún día' },
  { valor: 1, texto: 'Varios días' },
  { valor: 2, texto: 'Más de la mitad de los días' },
  { valor: 3, texto: 'Casi todos los días' },
]);
const DURANTE = 'Durante las últimas 2 semanas, ¿qué tan seguido ha tenido molestias debido a los siguientes problemas?';
const niveles = (cortes, puntos) => cortes.find(([hasta]) => puntos <= hasta)[1];
const suma = (r) => r.reduce((s, x) => s + x, 0);

export const QUESTIONNAIRES = Object.freeze({
  phq9: Object.freeze({
    id: 'phq9',
    nombre: 'PHQ-9 (estado de ánimo)',
    instrucciones: DURANTE,
    opciones: FRECUENCIA,
    preguntas: Object.freeze([
      'Poco interés o placer en hacer cosas',
      'Se ha sentido decaído(a), deprimido(a) o sin esperanzas',
      'Ha tenido dificultad para quedarse o permanecer dormido(a), o ha dormido demasiado',
      'Se ha sentido cansado(a) o con poca energía',
      'Sin apetito o ha comido en exceso',
      'Se ha sentido mal con usted mismo(a) – o que es un fracaso o que ha quedado mal con usted mismo(a) o con su familia',
      'Ha tenido dificultad para concentrarse en ciertas actividades, tales como leer el periódico o ver la televisión',
      '¿Se ha movido o hablado tan lento que otras personas podrían haberlo notado? o lo contrario – muy inquieto(a) o agitado(a) que ha estado moviéndose mucho más de lo normal',
      'Pensamientos de que estaría mejor muerto(a) o de lastimarse de alguna manera',
    ]),
    dificultad: Object.freeze({
      pregunta: 'Si marcó cualquiera de los problemas, ¿qué tanta dificultad le han dado estos problemas para hacer su trabajo, encargarse de las tareas del hogar, o llevarse bien con otras personas?',
      opciones: Object.freeze(['No ha sido difícil', 'Un poco difícil', 'Muy difícil', 'Extremadamente difícil']),
    }),
    puntuar: (r) => {
      const puntos = suma(r);
      return { puntos, de: 27, nivel: niveles([[4, 'mínimo'], [9, 'leve'], [14, 'moderado'], [19, 'moderadamente alto'], [27, 'alto']], puntos), atender: puntos >= 10, ayuda: r[8] > 0 };
    },
  }),
  gad7: Object.freeze({
    id: 'gad7',
    nombre: 'GAD-7 (ansiedad)',
    instrucciones: DURANTE,
    opciones: FRECUENCIA,
    preguntas: Object.freeze([
      'Se ha sentido nervioso(a), ansioso(a) o con los nervios de punta',
      'No ha sido capaz de parar o controlar su preocupación',
      'Se ha preocupado demasiado por motivos diferentes',
      'Ha tenido dificultad para relajarse',
      'Se ha sentido tan inquieto(a) que no ha podido quedarse quieto(a)',
      'Se ha molestado o irritado fácilmente',
      'Ha tenido miedo de que algo terrible fuera a pasar',
    ]),
    puntuar: (r) => {
      const puntos = suma(r);
      return { puntos, de: 21, nivel: niveles([[4, 'mínimo'], [9, 'leve'], [14, 'moderado'], [21, 'alto']], puntos), atender: puntos >= 10, ayuda: false };
    },
  }),
  who5: Object.freeze({
    id: 'who5',
    nombre: 'WHO-5 (bienestar)',
    instrucciones: 'Por favor, indique para cada una de las cinco afirmaciones cual define mejor como se ha sentido usted durante las últimas dos semanas. Observe que cifras mayores significan mayor bienestar.',
    opciones: Object.freeze([
      { valor: 5, texto: 'Todo el tiempo' },
      { valor: 4, texto: 'La mayor parte del tiempo' },
      { valor: 3, texto: 'Más de la mitad del tiempo' },
      { valor: 2, texto: 'Menos de la mitad del tiempo' },
      { valor: 1, texto: 'De vez en cuando' },
      { valor: 0, texto: 'Nunca' },
    ]),
    preguntas: Object.freeze([
      'Me he sentido alegre y de buen humor',
      'Me he sentido tranquilo y relajado',
      'Me he sentido activo y enérgico',
      'Me he despertado fresco y descansado',
      'Mi vida cotidiana ha estado llena de cosas que me interesan',
    ]),
    // La suma (0–25) por 4 da 0–100; suma menor que 13 o algún 0/1 = bienestar bajo
    puntuar: (r) => {
      const bajo = suma(r) < 13 || r.some((x) => x <= 1);
      return { puntos: suma(r) * 4, de: 100, nivel: bajo ? 'bienestar bajo' : 'bienestar adecuado', atender: bajo, ayuda: false };
    },
  }),
});

export function validateQuestionnaireAnswers(id, respuestas, dificultad = null) {
  const q = QUESTIONNAIRES[id];
  if (!q) return [`Cuestionario desconocido: ${id}. Usa: ${Object.keys(QUESTIONNAIRES).join(', ')}.`];
  const validos = new Set(q.opciones.map((o) => o.valor));
  const errores = [];
  if (!Array.isArray(respuestas) || respuestas.length !== q.preguntas.length || !respuestas.every((x) => validos.has(x))) {
    errores.push(`${q.nombre}: se necesitan ${q.preguntas.length} respuestas, cada una ${[...validos].sort().join(', ')}.`);
  }
  if (dificultad !== null && (!q.dificultad || !Number.isInteger(dificultad) || dificultad < 0 || dificultad > 3)) errores.push(`${q.nombre}: la dificultad va de 0 a 3 y solo aplica al PHQ-9.`);
  return errores;
}

const dayNumber = (iso) => Math.round(Date.parse(`${iso}T12:00:00Z`) / 86400000);

// Cada 2 semanas, a partir del domingo; queda pendiente hasta contestarlo
export function questionnaireDue(date, lastDate) {
  if (!lastDate) return true;
  const hoy = dayNumber(date);
  const domingo = hoy - new Date(`${date}T12:00:00Z`).getUTCDay();
  return domingo - dayNumber(lastDate) >= 10;
}
