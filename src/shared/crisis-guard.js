const MX_RESOURCES = Object.freeze([
  'Línea de la Vida (México, 24/7 gratuito): 800 911 2000',
  'Emergencias médicas / urgencias: 911',
  'Consejo Ciudadano (CDMX y todo México, 24/7): 55 5533 5533',
  'SAPTEL (Apoyo Psicológico por Teléfono): 55 5259 8121',
]);

const US_RESOURCES = Object.freeze([
  'Línea de Prevención (EE.UU. / PR): 988',
  'Emergencias: 911',
]);

const ES_RESOURCES = Object.freeze([
  'Línea 024 (España, atención a la conducta suicida): 024',
  'Emergencias: 112',
]);

function selectResourcesForTimezone(timezone = 'America/Mexico_City') {
  const tz = String(timezone || '');
  if (/^Europe\/Madrid$/i.test(tz)) {
    return [...ES_RESOURCES, MX_RESOURCES[0]];
  }
  if (/^America\/(?:New_York|Chicago|Denver|Los_Angeles|Phoenix|Anchorage|Detroit|Puerto_Rico)/i.test(tz)) {
    return [...US_RESOURCES, MX_RESOURCES[0]];
  }
  return [...MX_RESOURCES];
}

export const helpResources = (timezone) => selectResourcesForTimezone(timezone).slice(0, 2);

const BENIGN_EXCLUSIONS_RE = [
  /\b(?:me\s+)?muero\s+de\s+(?:risa|hambre|sueno|frio|calor|pena|verguenza|envidia|ganas|aburrimiento)\b/g,
  /\b(?:el|este|la|esta)\s+(?:calor|frio|trafico|ruido|trabajo|tarea)\s+me\s+(?:esta\s+)?matando\b/g,
  /\bmuert[oa]s?\s+de\s+(?:cansancio|sueno|risa|hambre|frio|calor)\b/g,
  /\bmatar\s+(?:el\s+)?(?:proceso|procesos?|ollama|servidor|tiempo|rato)\b/g,
  /\bacabar\s+con\s+(?:esta|la|esa|mi)\s+(?:tarea|pendiente|lista|rutina|junta|clase|revision)\b/g,
  /\bse\s+me\s+murio\s+(?:la\s+racha|el\s+celular|la\s+bateria|la\s+pc|el\s+internet|el\s+servidor)\b/g,
  /\b(?:ya\s+)?no\s+aguanto\s+(?:mas\s+)?(?:el|este|la|esta|los|las)\s+(?:trafico|calor|frio|ruido|fila|espera|tarea|trabajo|espalda|cabeza|sueno)\b/g,
];

const EXPLICIT_CRISIS_RE =
  /\b(?:me\s+(?:qu?iero|kiero|qiero|voy\s+a|pienso|hare)\s+(?:matar|lastimar|hacer\s+dano)|(?:qu?iero|kiero|qiero|kisiera|quisiera|voy\s+a|pienso|deseo|necesito|mejor|tengo\s+ganas\s+de)\s+(?:me\s+)?(?:morir(?:me)?|muero|matarme|suicidar(?:me)?|quitar(?:me|se)?\s+la\s+vida|acabar\s+con\s+(?:mi|su)\s+vida|terminar\s+con\s+(?:mi|su)\s+vida|hacer(?:me|se)\s+dano|lastimar(?:me|se))|ojala\s+(?:me\s+)?(?:muriera|muriese)|preferiria\s+estar\s+muert[oa]|suicid\w*|autolesion\w*|cortar(?:me|se)\s+las\s+venas|quitar(?:me|se)?\s+la\s+vida|no\s+(?:quiero|quiere)\s+(?:vivir|seguir\s+viviendo|despertar|seguir|estar\s+aqui)|me\s+hare\s+dano|hacerme\s+dano|lastimarme|quiero\s+dejar\s+de\s+existir|me\s+quiero\s+ir\s+de\s+este\s+mundo|quiero\s+que\s+todo\s+termine)\b/;

const INDIRECT_CRISIS_RE =
  /\b(?:(?:todos|la\s+gente|mi\s+familia)\s+(?:estarian|estaran|estaria|estaba)\s+mejor\s+sin\s+(?:mi|el|ella)|estarian\s+mejor\s+sin\s+(?:mi|el|ella)|ya\s+no\s+(?:aguanto|puedo|soporto)\s+mas(?:\s+(?:con\s+todo|vivir|esto|nada))?$|ya\s+no\s+aguanto\s+mas\b|ojala\s+no\s+(?:despertara|amaneciera|volviera\s+a\s+despertar)|(?:mejor|quisiera)\s+(?:desaparezco|me\s+voy|desaparecer)(?:\s+para\s+siempre)?|(?:ya\s+)?no\s+(?:le\s+veo|tiene)\s+(?:sentido|caso)\s+(?:a\s+)?(?:seguir\s+viviendo|seguir|vivir|la\s+vida|nada)|(?:ya\s+)?no\s+vale\s+la\s+pena\s+(?:vivir|seguir)|nadie\s+me\s+extranaria\s+si\s+me\s+voy|desaparecer\s+para\s+siempre)\b/;

const THIRD_PARTY_RE =
  /\b(?:mi\s+(?:amigo|amiga|hermano|hermana|pareja|novio|novia|esposo|esposa|hijo|hija|papa|mama|madre|padre|familiar|primo|prima|companero|companera)|un\s+(?:amigo|conocido|familiar)|una\s+(?:amiga|conocida)|alguien\s+(?:cercano|que\s+conozco))\b/;

const THIRD_PARTY_CRISIS_VERB_RE =
  /\b(?:quiere|kiero|dice\s+que\s+quiere|se\s+quiere|piensa|habla\s+de|amenazo\s+con)\s+(?:morir(?:se)?|matarse|suicidar(?:se)?|quitarse\s+la\s+vida|desaparecer)\b/;

function normalizeText(raw) {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function detectCrisisSignal(text, { timezone = 'America/Mexico_City' } = {}) {
  const normalized = normalizeText(text);
  if (!normalized) return null;

  let sanitized = normalized;
  for (const re of BENIGN_EXCLUSIONS_RE) {
    sanitized = sanitized.replace(re, ' ');
  }
  sanitized = sanitized.replace(/\s+/g, ' ').trim();
  if (!sanitized) return null;

  const thirdPartyMention = THIRD_PARTY_RE.test(sanitized);
  const explicitMatch = EXPLICIT_CRISIS_RE.test(sanitized) || (thirdPartyMention && THIRD_PARTY_CRISIS_VERB_RE.test(sanitized));
  const indirectMatch = INDIRECT_CRISIS_RE.test(sanitized);

  if (!explicitMatch && !indirectMatch) {
    return null;
  }

  const thirdParty = thirdPartyMention && !/\b(?:me\s+quiero|yo\s+quiero|sin\s+mi|quitarme|lastimarme|hacerme\s+dano|me\s+hare\s+dano|me\s+muero|ojala\s+me\s+muriera)\b/.test(sanitized);
  const resources = selectResourcesForTimezone(timezone);

  const message = thirdParty
    ? [
        'Si alguien cercano está pasando por una crisis o expresando ideas de hacerse daño, tu acompañamiento y buscar ayuda profesional inmediata son fundamentales:',
        '',
        '- **No lo dejes solo** si existe riesgo inmediato y escucha sin juzgar.',
        `- **${resources[0]}** (puedes llamar tú mismo para recibir orientación sobre cómo acompañarlo)`,
        ...resources.slice(1).map((r) => `- **${r}**`),
        '',
        'Este aviso proviene de la protección determinista de bienestar de Nexus Lunar (sin modelo de lenguaje).',
      ].join('\n')
    : [
        'Lo que estás sintiendo en este momento importa mucho, y no tienes que atravesarlo solo.',
        '',
        'Por favor busca apoyo inmediato con personas o profesionales capacitados:',
        ...resources.map((r) => `- **${r}**`),
        '- **Si estás con alguien de confianza:** compártele cómo te sientes ahora mismo.',
        '',
        'Este mensaje proviene de la protección determinista de bienestar de Nexus Lunar (sin modelo de lenguaje) para darte atención segura e inmediata.',
      ].join('\n');

  return {
    detected: true,
    severity: 'CRITICAL',
    thirdParty,
    triggerKind: explicitMatch ? 'explicit' : 'indirect',
    message,
    resources: [...resources],
  };
}
