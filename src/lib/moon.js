const SYNODIC_MONTH_DAYS = 29.53058867;
const REF_NEW_MOON_UTC_MS = Date.UTC(2000, 0, 6, 18, 14, 0);
const MS_PER_DAY = 86400000;
const MOON_NAMES_ZH = ['新月', '娥眉月', '上弦月', '盈凸月', '满月', '亏凸月', '下弦月', '残月'];

export function getMoonPhase(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  const ms = Number.isFinite(d.getTime()) ? d.getTime() : Date.now();
  const daysSince = (ms - REF_NEW_MOON_UTC_MS) / MS_PER_DAY;
  const age = ((daysSince % SYNODIC_MONTH_DAYS) + SYNODIC_MONTH_DAYS) % SYNODIC_MONTH_DAYS;
  const phase = age / SYNODIC_MONTH_DAYS;
  const idx = Math.floor(((phase + 1 / 16) % 1) * 8);
  return {
    phase,
    age,
    nameZh: MOON_NAMES_ZH[idx] || '满月',
  };
}
