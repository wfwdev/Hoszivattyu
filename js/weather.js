// Napi kinti átlaghőmérséklet és páratartalom Bándra az Open-Meteóból (ingyenes, kulcs nélkül, CC BY 4.0).
// Az óránkénti értékekből számol átlagot, minimumot és maximumot.
import { SETTINGS } from './config.js';
import { todayStr, daysBetween } from './util.js';

const avg = a => a.reduce((s, v) => s + v, 0) / a.length;
const r1 = v => Math.round(v * 10) / 10;

let nowCache = null;
/** Pillanatnyi kinti hőmérséklet és páratartalom (15 percig megjegyezve) */
export async function fetchNow() {
  if (nowCache && Date.now() - nowCache.at < 15 * 60000) return nowCache;
  const q = new URLSearchParams({ latitude: SETTINGS.lat, longitude: SETTINGS.lon,
    current: 'temperature_2m,relative_humidity_2m', timezone: SETTINGS.timezone });
  const res = await fetch(`https://api.open-meteo.com/v1/forecast?${q}`);
  if (!res.ok) throw new Error(`Időjárás-API hiba (${res.status})`);
  const c = (await res.json()).current;
  if (c?.temperature_2m == null) throw new Error('Nincs időjárás-adat');
  nowCache = { t: c.temperature_2m, h: c.relative_humidity_2m, at: Date.now() };
  return nowCache;
}

export async function fetchDayWeather(date) {
  const today = todayStr();
  // Régebbi napokhoz az archív végpont, a friss napokhoz (és a maihoz) az előrejelző végpont kell
  const base = daysBetween(date, today) > 60
    ? 'https://archive-api.open-meteo.com/v1/archive'
    : 'https://api.open-meteo.com/v1/forecast';
  const q = new URLSearchParams({
    latitude: SETTINGS.lat, longitude: SETTINGS.lon,
    hourly: 'temperature_2m,relative_humidity_2m',
    timezone: SETTINGS.timezone, start_date: date, end_date: date,
  });
  const res = await fetch(`${base}?${q}`);
  if (!res.ok) throw new Error(`Időjárás-API hiba (${res.status})`);
  const j = await res.json();
  const t = (j.hourly?.temperature_2m || []).filter(v => v !== null);
  const h = (j.hourly?.relative_humidity_2m || []).filter(v => v !== null);
  if (!t.length) throw new Error('Erre a napra nincs időjárás-adat');
  return {
    tOut: r1(avg(t)), tOutMin: r1(Math.min(...t)), tOutMax: r1(Math.max(...t)),
    hum: h.length ? Math.round(avg(h)) : null,
    wxAuto: true,
    wxFull: date < today, // a mai nap még részben előrejelzés – később automatikusan frissül
    wxAt: Date.now(),
  };
}

/**
 * Háttérfrissítés: azoknak a múltbeli napoknak, ahol az időjárás automatikus, de még nem végleges
 * (pl. este rögzítetted, és a nap hátralévő része előrejelzés volt), újra lekéri a végleges értékeket.
 */
const tried = new Set();
export function refreshPendingWeather(store) {
  const today = todayStr();
  for (const [date, d] of store.days) {
    if (date >= today || tried.has(date)) continue;
    const missing = d.tOut === null || d.tOut === undefined;
    // Csak akkor kérjük le újra, ha hiányzik, vagy automatikus és még nem végleges.
    // Kézzel írt / importált értékhez (wxAuto nem true) nem nyúlunk.
    if (!(missing && d.wxAuto !== false) && !(d.wxAuto === true && !d.wxFull)) continue;
    tried.add(date);
    fetchDayWeather(date).then(wx => store.patchDay(date, wx)).catch(() => {});
  }
}
