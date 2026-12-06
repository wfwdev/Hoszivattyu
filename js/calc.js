// Minden számított érték egy helyen – ugyanazok a képletek, mint a táblázatban.
import { daysBetween } from './util.js';

const n = v => (v === null || v === undefined || v === '' ? null : Number(v));
const avg = a => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : null);

/** Érvényes áramár egy adott napra (a legutolsó, ami addig érvénybe lépett) */
export function priceFor(prices, date, fallback = null) {
  let p = fallback;
  for (const row of prices) if (row.validFrom <= date) p = row.price;
  return p;
}

/**
 * A teljes napsorból kiszámolja a napi mutatókat. A napi különbségek (Be/Ki, üzemóra, patron)
 * az előző rögzített naphoz képest számolódnak, ezért mindig a teljes sort kell átadni.
 * @param {Map<string, object>} days  dátum → nyers rekord
 * @param {Array<{validFrom:string, price:number}>} prices  dátum szerint rendezve
 * @returns {Map<string, object>} dátum → számított sor
 */
export function deriveAll(days, prices, fallbackPrice = null) {
  const out = new Map();
  const dates = [...days.keys()].sort();
  let prevC = null;          // utolsó nap, ahol a Be/Ki és az üzemóra is megvan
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
    m.span = 1;
    if (m.starts !== null && m.hours !== null) {
      if (prevC) {
        m.startsDay = m.starts - prevC.starts;
        m.hoursDay = m.hours - prevC.hours;
        m.perHour = m.hoursDay > 0 ? m.startsDay / m.hoursDay : null;
        m.span = daysBetween(prevC.date, date);
      }
      m.minPerStart = m.starts > 0 ? (m.hours * 60) / m.starts : null;
      m.startsPerHourTotal = m.hours > 0 ? m.starts / m.hours : null;
      if (m.minPerStart !== null && prevMin) m.change = ((m.minPerStart - prevMin) / prevMin) * 100;
      prevC = { date, starts: m.starts, hours: m.hours };
      prevMin = m.minPerStart;
    }

    // Patron: összesített számlálóból napi különbség
    m.patronHeatDay = m.patronHeat !== null && prevPH !== null ? m.patronHeat - prevPH : null;
    m.patronWaterDay = m.patronWater !== null && prevPW !== null ? m.patronWater - prevPW : null;
    if (m.patronHeat !== null) prevPH = m.patronHeat;
    if (m.patronWater !== null) prevPW = m.patronWater;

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
                   'totKwh', 'totCop', 'totOut', 'startsDay', 'hoursDay']) A[k] = mean(k);
  // Súlyozott (valódi) időszaki COP: összes leadott hő / összes felvett áram
  A.totCopWeighted = S.totKwh > 0 && S.totOut !== null ? S.totOut / S.totKwh : null;
  return { sum: S, avg: A };
}
