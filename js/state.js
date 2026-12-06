// Közös állapot – a Firebase- és a demó-adatréteg is ezt tölti.
export function createState() {
  const listeners = new Set();
  return {
    authReady: false,   // tudjuk-e már, be van-e lépve
    loaded: false,      // megjöttek-e az első adatok
    user: null,         // { uid, email }
    demo: false,
    pending: false,     // van-e még a szerverre fel nem töltött módosítás
    offline: false,
    error: null,
    days: new Map(),    // 'ÉÉÉÉ-HH-NN' → nyers napi rekord
    weeks: new Map(),   // hétfő dátuma → { program }
    prices: [],         // [{ validFrom, price }] dátum szerint rendezve
    onChange(fn) { listeners.add(fn); },
    emit() { listeners.forEach(fn => fn()); },
    fail(err) {
      console.error(err);
      this.error = err?.code === 'permission-denied'
        ? `Nincs jogosultság az adatbázishoz. Írd be ezt az azonosítót a firestore.rules fájlba, majd tedd közzé a szabályokat: ${this.user?.uid ?? ''}`
        : (err?.message || String(err));
      this.emit();
    },
  };
}

/** Napi rekord tisztítása mentés előtt: csak az ismert mezők, üres → null */
export const DAY_FIELDS = ['tIn', 'tOut', 'tOutMin', 'tOutMax', 'hum', 'wxAuto', 'wxFull', 'wxAt',
  'heatKwh', 'heatOut', 'waterKwh', 'waterOut', 'totKwh', 'totOut', 'patronHeat', 'patronWater', 'starts', 'hours', 'note'];
export function cleanDay(data) {
  const out = {};
  for (const k of DAY_FIELDS) {
    const v = data[k];
    out[k] = v === undefined || v === '' || (typeof v === 'number' && Number.isNaN(v)) ? null : v;
  }
  out.updatedAt = Date.now();
  return out;
}

/**
 * Betöltés tervezése: ellenőrzi a fájl tartalmát, és összeállítja az írások listáját.
 * Alapból a meglévő napokat / heteket / árakat nem írja felül.
 * @returns {{ list: Array<[string, string, object]>, count: { days, weeks, prices, skipped } }}
 */
export function planImport(s, data, overwrite = false) {
  if (!data || typeof data !== 'object' || typeof data.days !== 'object') throw new Error('Ez nem a hőszivattyú-napló adatfájlja.');
  const isDate = d => /^\d{4}-\d{2}-\d{2}$/.test(d);
  const list = [];
  const count = { days: 0, weeks: 0, prices: 0, skipped: 0 };
  for (const [date, d] of Object.entries(data.days)) {
    if (!isDate(date) || !d || typeof d !== 'object') throw new Error(`Hibás nap a fájlban: ${date}`);
    if (!overwrite && s.days.has(date)) { count.skipped++; continue; }
    list.push(['days', date, cleanDay(d)]); count.days++;
  }
  for (const [id, w] of Object.entries(data.weeks || {})) {
    if (!isDate(id) || !w?.program) continue;
    if (!overwrite && s.weeks.has(id)) { count.skipped++; continue; }
    list.push(['weeks', id, { program: String(w.program), updatedAt: Date.now() }]); count.weeks++;
  }
  for (const p of data.prices || []) {
    if (!isDate(p?.validFrom) || !(Number(p.price) >= 0)) continue;
    if (!overwrite && s.prices.some(x => x.validFrom === p.validFrom)) { count.skipped++; continue; }
    list.push(['prices', p.validFrom, { price: Number(p.price) }]); count.prices++;
  }
  return { list, count };
}
