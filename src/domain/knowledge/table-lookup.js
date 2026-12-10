// Búsqueda de filas en tablas del protocolo (tipo "tabla").
// Las columnas de búsqueda son las de "busca_por"; "edad_anios" se busca con
// edad_min / edad_max. Sin fila que aplique → null (regla 5: "Sin datos").

export function lookupTableRow(tabla, criterios = {}) {
  if (!tabla || !Array.isArray(tabla.filas)) return null;
  const keys = Array.isArray(tabla.busca_por) ? tabla.busca_por : [];
  const matches = tabla.filas.filter((fila) =>
    keys.every((key) => {
      if (key === 'edad_anios') {
        const edad = criterios.edad_anios;
        if (typeof edad !== 'number') return false;
        return (fila.edad_min ?? Number.NEGATIVE_INFINITY) <= edad && edad <= (fila.edad_max ?? Number.POSITIVE_INFINITY);
      }
      return criterios[key] !== undefined && fila[key] === criterios[key];
    })
  );
  return matches.length === 1 ? matches[0] : null;
}
