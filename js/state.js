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
  'heatKwh', 'heatOut', 'waterKwh', 'waterOut', 'patronHeat', 'patronWater', 'starts', 'hours', 'note'];
export function cleanDay(data) {
  const out = {};
  for (const k of DAY_FIELDS) {
    const v = data[k];
    out[k] = v === undefined || v === '' || (typeof v === 'number' && Number.isNaN(v)) ? null : v;
  }
  out.updatedAt = Date.now();
  return out;
}
