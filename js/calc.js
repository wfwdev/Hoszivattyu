// Minden számított érték egy helyen – ugyanazok a képletek, mint a táblázatban.
import { daysBetween, addDays, todayStr } from './util.js';

const n = v => (v === null || v === undefined || v === '' ? null : Number(v));
const avg = a => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : null);

/** Érvényes áramár egy adott napra (a legutolsó, ami addig érvénybe lépett) */
export function priceFor(prices, date, fallback = null) {
  let p = fallback;
  for (const row of prices) if (row.validFrom <= date) p = row.price;
  return p;
}

// ---------- Termosztát-idővonal ----------
// Időpontok helyi időben, 'ÉÉÉÉ-HH-NNTÓÓ:PP' formában; percre számolunk (a nyári/téli óraátállítást figyelmen kívül hagyva).
const toMin = s => {
  const [d, t = '00:00'] = s.split('T');
  const [y, mo, dd] = d.split('-').map(Number);
  const [h, mi] = t.split(':').map(Number);
  return Date.UTC(y, mo - 1, dd, h, mi) / 60000;
};
const hhmm = m => { const x = ((m % 1440) + 1440) % 1440; return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`; };

/** A napi programok időrendben: [{ at, value: [{t, v}] }]. Egy program a következőig (vagy a leállításig) él. */
export const programs = changes => [...(changes?.values?.() ?? [])]
  .filter(c => c.type === 'program' && c.at && Array.isArray(c.value)).sort((a, b) => a.at.localeCompare(b.at));

/**
 * A termosztát-váltások időrendben: a kézi váltások és a napi program ismétlődései együtt (holnapig előre).
 * A kézi váltás a következő programváltásig érvényes; azonos időpontban a kézi számít.
 */
export function thermoEvents(changes, until = addDays(todayStr(), 2)) {
  const manual = [...(changes?.values?.() ?? [])]
    .filter(c => c.type === 'termosztat' && c.at && c.value !== null && Number.isFinite(Number(c.value)))
    .map(c => ({ t: toMin(c.at), at: c.at, v: Number(c.value) }));
  const auto = [];
  const progs = programs(changes);
  progs.forEach((p, i) => {
    const end = progs[i + 1]?.at ?? `${until}T00:00`;
    for (let d = p.at.slice(0, 10); d <= end.slice(0, 10) && d < until; d = addDays(d, 1)) {
      for (const x of p.value) {
        const at = `${d}T${x.t}`;
        if (at >= p.at && at < end) auto.push({ t: toMin(at), at, v: x.v, auto: true });
      }
    }
  });
  // Stabil rendezés: azonos időpontnál a kézi kerül hátrébb, így az marad érvényben
  return [...auto, ...manual].sort((a, b) => a.t - b.t);
}

/**
 * Egy időszak (from → to) termosztát-szakaszai és időarányos átlaga.
 * @returns {null | { segs: Array<{from:string,to:string,v:number,hours:number}>, avg, min, max, changed }}
 */
export function thermoBetween(events, from, to) {
  const a = toMin(from), b = toMin(to);
  if (!events.length || b <= a) return null;
  let cur = null, i = 0;
  while (i < events.length && events[i].t <= a) cur = events[i++].v;
  const raw = [];
  let start = a;
  for (; i < events.length && events[i].t < b; i++) {
    raw.push({ s: start, e: events[i].t, v: cur });
    cur = events[i].v; start = events[i].t;
  }
  raw.push({ s: start, e: b, v: cur });
  // Ismeretlen (az első váltás előtti) részek kihagyása, azonos egymás utániak összevonása
  const segs = [];
  for (const r of raw) {
    if (r.v === null || r.e <= r.s) continue;
    const last = segs[segs.length - 1];
    if (last && last.v === r.v && last.e === r.s) last.e = r.e; else segs.push({ ...r });
  }
  if (!segs.length) return null;
  const mins = segs.reduce((s, x) => s + (x.e - x.s), 0);
  return {
    segs: segs.map(x => ({ from: hhmm(x.s), to: x.e % 1440 === 0 ? '24:00' : hhmm(x.e), v: x.v, hours: (x.e - x.s) / 60 })),
    avg: segs.reduce((s, x) => s + x.v * (x.e - x.s), 0) / mins,
    min: Math.min(...segs.map(x => x.v)), max: Math.max(...segs.map(x => x.v)),
    changed: segs.length > 1,
  };
}

/**
 * A teljes napsorból kiszámolja a napi mutatókat. A napi különbségek (Be/Ki, üzemóra, patron)
 * az előző rögzített naphoz képest számolódnak, ezért mindig a teljes sort kell átadni.
 * @param {Map<string, object>} days  dátum → nyers rekord
 * @param {Array<{validFrom:string, price:number}>} prices  dátum szerint rendezve
 * @returns {Map<string, object>} dátum → számított sor
 */
export function deriveAll(days, prices, fallbackPrice = null, opts = {}) {
  const events = thermoEvents(opts.changes);
  const readTime = opts.readTime || '20:00';
  const now = opts.now || null; // a mai nap idővonala csak eddig tart
  const out = new Map();
  const dates = [...days.keys()].sort();
  let prevC = null;          // utolsó nap, ahol a Be/Ki és az üzemóra is megvan (+ leolvasás ideje)
  let prevMin = null;        // előző perc/kapcsolás érték
  let prevPH = null, prevPW = null; // patron számlálók utolsó értéke

  for (const date of dates) {
    const r = days.get(date);
    const tIn = n(r.tIn), tOut = n(r.tOut);
    const hk = n(r.heatKwh), ho = n(r.heatOut), wk = n(r.waterKwh), wo = n(r.waterOut);

    const m = { date, raw: r, tIn, tOut, hum: n(r.hum), tOutMin: n(r.tOutMin), tOutMax: n(r.tOutMax),
      heatKwh: hk, heatOut: ho, waterKwh: wk, waterOut: wo, note: r.note || '',
      starts: n(r.starts), hours: n(r.hours), patronHeat: n(r.patronHeat), patronWater: n(r.patronWater) };

    // COP-ok: előállítás / fogyasztás
    m.heatCop = hk > 0 && ho !== null ? ho / hk : null;
    m.waterCop = wk > 0 && wo !== null ? wo / wk : null;
    // Összesen: ha külön be van írva (régi, importált napok), az számít; különben fűtés + víz
    const sumK = hk === null && wk === null ? null : (hk ?? 0) + (wk ?? 0);
    const sumO = ho === null && wo === null ? null : (ho ?? 0) + (wo ?? 0);
    m.totKwh = n(r.totKwh) ?? sumK;
    m.totOut = n(r.totOut) ?? sumO;
    m.legacy = n(r.totKwh) !== null;
    m.totCop = m.totKwh > 0 && m.totOut !== null ? m.totOut / m.totKwh : null;

    // Fokonap (a táblázat képlete): fűtési fogyasztás / (benti átlag + |kinti átlag|)
    m.fokonap = hk !== null && tIn !== null && tOut !== null && tIn + Math.abs(tOut) > 0
      ? hk / (tIn + Math.abs(tOut)) : null;

    // Költség: teljes fogyasztás × áramár
    m.price = priceFor(prices, date, fallbackPrice);
    m.cost = m.totKwh !== null && m.price !== null ? m.totKwh * m.price : null;

    // Számlálók
    m.startsDay = m.hoursDay = m.perHour = m.minPerStart = m.change = m.startsPerHourTotal = null;
    m.thermoRead = m.readFrom = m.readTo = m.readAt = null;
    m.span = 1;
    if (m.starts !== null && m.hours !== null) {
      m.readAt = r.readAt || readTime;
      if (prevC) {
        // A kapcsolások a két leolvasás közötti időszakra vonatkoznak (pl. előző nap 20:00 → aznap 20:00)
        m.readFrom = `${prevC.date}T${prevC.readAt}`;
        m.readTo = `${date}T${m.readAt}`;
        m.thermoRead = thermoBetween(events, m.readFrom, m.readTo);
        m.startsDay = m.starts - prevC.starts;
        m.hoursDay = m.hours - prevC.hours;
        m.perHour = m.hoursDay > 0 ? m.startsDay / m.hoursDay : null;
        m.span = daysBetween(prevC.date, date);
      }
      m.minPerStart = m.starts > 0 ? (m.hours * 60) / m.starts : null;
      m.startsPerHourTotal = m.hours > 0 ? m.starts / m.hours : null;
      if (m.minPerStart !== null && prevMin) m.change = ((m.minPerStart - prevMin) / prevMin) * 100;
      prevC = { date, starts: m.starts, hours: m.hours, readAt: m.readAt };
      prevMin = m.minPerStart;
    }

    // Patron: összesített számlálóból napi különbség
    m.patronHeatDay = m.patronHeat !== null && prevPH !== null ? m.patronHeat - prevPH : null;
    m.patronWaterDay = m.patronWater !== null && prevPW !== null ? m.patronWater - prevPW : null;
    if (m.patronHeat !== null) prevPH = m.patronHeat;

    // Hatékonyság % (a táblázat képlete):
    // 100 − (benti + |kinti|) / páratartalom × összes előállítás × kapcsolás/óra − aznapi patron-fűtés
    m.efficiency = tIn !== null && tOut !== null && m.hum > 0 && m.totOut !== null && m.perHour !== null
      ? 100 - ((tIn + Math.abs(tOut)) / m.hum) * m.totOut * m.perHour - (m.patronHeatDay ?? 0)
      : null;
    if (m.patronWater !== null) prevPW = m.patronWater;

    // Termosztát a naptári napon (a mai napon csak a mostani időpontig)
    let dayEnd = `${addDays(date, 1)}T00:00`;
    if (now && now < dayEnd) dayEnd = now;
    m.thermoDay = dayEnd > `${date}T00:00` ? thermoBetween(events, `${date}T00:00`, dayEnd) : null;

    out.set(date, m);
  }
  return out;
}

/** Heti (vagy bármilyen időszaki) összesítés – a táblázat „Heti össz” és „Heti átlag” sorai */
export function summarize(rows) {
  const col = k => rows.map(r => r?.[k]).filter(v => v !== null && v !== undefined && !Number.isNaN(v));
  const sum = k => { const c = col(k); return c.length ? c.reduce((s, v) => s + v, 0) : null; };
  const mean = k => avg(col(k));
  const S = {}, A = {};
  for (const k of ['heatKwh', 'heatOut', 'waterKwh', 'waterOut', 'totKwh', 'totOut', 'fokonap', 'startsDay', 'hoursDay',
                   'change', 'cost', 'patronHeatDay', 'patronWaterDay']) S[k] = sum(k);
  for (const k of ['tIn', 'tOut', 'hum', 'heatKwh', 'heatOut', 'heatCop', 'waterKwh', 'waterOut', 'waterCop', 'fokonap',
                   'totKwh', 'totCop', 'totOut', 'startsDay', 'hoursDay', 'efficiency']) A[k] = mean(k);
  // Súlyozott (valódi) időszaki COP: összes leadott hő / összes felvett áram
  A.totCopWeighted = S.totKwh > 0 && S.totOut !== null ? S.totOut / S.totKwh : null;
  return { sum: S, avg: A };
}

/** Lineáris illesztés (legkisebb négyzetek) */
export function linfit(pts) {
  if (pts.length < 5) return null;
  const n = pts.length;
  const sx = pts.reduce((s, p) => s + p.x, 0), sy = pts.reduce((s, p) => s + p.y, 0);
  const sxx = pts.reduce((s, p) => s + p.x * p.x, 0), sxy = pts.reduce((s, p) => s + p.x * p.y, 0);
  const den = n * sxx - sx * sx;
  if (Math.abs(den) < 1e-9) return null;
  const b = (n * sxy - sx * sy) / den, a = (sy - b * sx) / n;
  const xs = pts.map(p => p.x);
  return { a, b, x1: Math.min(...xs), x2: Math.max(...xs) };
}

/**
 * A megszokott érték adott kinti hőmérsékleten: egyenes a korábbi napokra, sd = a napok szórása az egyenes körül.
 * A fűtés/víz bontás nélküli (pontatlanabb) napokat kihagyja, ha nélkülük is van elég adat.
 */
export function normalFor(rows, key, tOut) {
  const ok = rows.filter(m => m.tOut !== null && m[key] !== null && m[key] !== undefined);
  const clean = ok.filter(m => !(m.legacy && m.heatKwh === null));
  const use = clean.length >= 8 ? clean : ok;
  if (use.length < 8) return null;
  const f = linfit(use.map(m => ({ x: m.tOut, y: m[key] })));
  if (!f) return null;
  const at = x => f.a + f.b * x;
  const sd = Math.sqrt(use.reduce((s, m) => s + (m[key] - at(m.tOut)) ** 2, 0) / (use.length - 2));
  // A mért tartományon túlra csak a szélső értékig számolunk
  return { value: at(Math.min(f.x2 + 3, Math.max(f.x1 - 3, tOut))), sd, n: use.length };
}
