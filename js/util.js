// Dátum- és számformázó segédek. A dátumok mindenhol 'ÉÉÉÉ-HH-NN' szövegek.

const pad = n => String(n).padStart(2, '0');

export function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function nowStr() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function toUTC(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}
function fromUTC(dt) {
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

export function isDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s || '')) return false;
  return fromUTC(toUTC(s)) === s;
}
export function addDays(s, n) {
  const dt = toUTC(s);
  dt.setUTCDate(dt.getUTCDate() + n);
  return fromUTC(dt);
}
export function daysBetween(a, b) {
  return Math.round((toUTC(b) - toUTC(a)) / 86400000);
}
/** A hét hétfője */
export function mondayOf(s) {
  const wd = (toUTC(s).getUTCDay() + 6) % 7; // hétfő = 0
  return addDays(s, -wd);
}
/** ISO hét száma */
export function isoWeek(s) {
  const dt = toUTC(s);
  const day = (dt.getUTCDay() + 6) % 7;
  dt.setUTCDate(dt.getUTCDate() - day + 3);
  const firstThu = new Date(Date.UTC(dt.getUTCFullYear(), 0, 4));
  return 1 + Math.round(((dt - firstThu) / 86400000 - 3 + ((firstThu.getUTCDay() + 6) % 7)) / 7);
}

const MONTHS = ['jan.', 'febr.', 'márc.', 'ápr.', 'máj.', 'jún.', 'júl.', 'aug.', 'szept.', 'okt.', 'nov.', 'dec.'];
const WEEKDAYS = ['Hétfő', 'Kedd', 'Szerda', 'Csütörtök', 'Péntek', 'Szombat', 'Vasárnap'];

export const huDay = s => `${MONTHS[toUTC(s).getUTCMonth()]} ${toUTC(s).getUTCDate()}.`;
export const huWeekday = s => WEEKDAYS[(toUTC(s).getUTCDay() + 6) % 7];
export const huFull = s => `${s.slice(0, 4)}. ${huDay(s)}`;

/** Magyar számformátum; null → '–' (vagy a megadott üres jel) */
export function fmt(v, d = 1, empty = '–') {
  if (v === null || v === undefined || Number.isNaN(v)) return empty;
  return Number(v).toLocaleString('hu-HU', { minimumFractionDigits: d, maximumFractionDigits: d });
}
/** Hőmérséklet: egész fok tizedes nélkül (24 °C), egyébként egy tizedes (23,5 °C) */
export const fmtT = v => fmt(v, Number.isInteger(Number(v)) ? 0 : 1);
export const fmtSigned = (v, d = 2) => (v > 0 ? '+' : '') + fmt(v, d);

/** Beírt szöveg → szám (vesszőt is elfogad). Üres → null, hibás → NaN */
export function parseNum(s) {
  const t = String(s ?? '').replace(/\s/g, '').replace(',', '.');
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
}
/** Számból beviteli mező értéke (felesleges nullák nélkül, tizedesvesszővel) */
export function toInput(v) {
  if (v === null || v === undefined || v === '') return '';
  return String(Math.round(Number(v) * 1000) / 1000).replace('.', ',');
}

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
