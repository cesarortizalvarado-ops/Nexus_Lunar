import { makeDemand } from '../../../domain/planning/demand-contract.js';

const AREA_TO_KIND = {
  learning: 'learning',
  creative: 'creative',
  home_logistics: 'admin',
  health_medical: 'health',
  social: 'social',
  career: 'project_work',
  family_care: 'admin',
  fiscal: 'admin',
};

export function collectSpaceDemands({ spaceItems = [] } = {}) {
  const demands = [];
  const active = spaceItems.filter((item) => !item.is_deleted && (!item.status || item.status === 'active'));

  for (const item of active) {
    const attrs = typeof item.attrs_json === 'string'
      ? (() => { try { return JSON.parse(item.attrs_json); } catch { return {}; } })()
      : (item.attrs || {});
    const hoursPerWeek = Number(item.hoursPerWeek ?? attrs.hoursPerWeek ?? 0);
    const minutesPerWeek = Number(item.minutesPerWeek ?? attrs.minutesPerWeek ?? (hoursPerWeek > 0 ? hoursPerWeek * 60 : 0));
    if (!Number.isFinite(minutesPerWeek) || minutesPerWeek <= 0) continue;

    const kind = item.kind === 'book' || attrs.subtype === 'book'
      ? 'reading'
      : (AREA_TO_KIND[item.area] || 'project_work');

    demands.push(
      makeDemand({
        id: `space:${item.id}`,
        kind,
        title: item.title || 'Espacio personalizado',
        source: { area: item.area || 'spaces', entityType: 'space_item', entityId: String(item.id) },
        minutesPerWeek: Math.round(minutesPerWeek),
        session: { min: 30, ideal: 60, max: 90 },
        dueDate: item.due_date || null,
        priorityTier: Number(item.priority) <= 2 ? 'IMPORTANT' : 'COMPLEMENTARY',
        explanation: `Dedicación semanal del espacio ${item.area || 'personal'}`,
      })
    );
  }

  return demands;
}
