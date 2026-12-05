// Futtatás: node test/calc.test.mjs
// A számított értékeket a táblázat képernyőképén látható értékekkel veti össze (a táblázat kerekítésével).
import { deriveAll, summarize } from '../js/calc.js';
import { SEED_DAYS, SEED_PRICES } from '../js/seed.js';

const days = new Map(SEED_DAYS.map(d => [d.date, d]));
const rows = deriveAll(days, SEED_PRICES);

// dátum: [COP fűtés, COP víz, fokonap, össz kWh, COP össz, össz előáll., Be/Ki napi, üzemóra napi, kapcs/óra, perc/kapcs, eltérés %, kapcs össz/óra, költség]
const EXPECT = {
  '2026-11-24': [3.40, 2.81, 0.62, 16.7, 3.35, 55.9,  2, 10, 0.2, 42.00,  0.38, 1.43, 392.78],
  '2026-11-25': [3.75, 2.82, 0.38, 11.5, 3.57, 41.1, 27,  9, 3.0, 41.81, -0.44, 1.43, 270.48],
  '2026-11-26': [3.74, 3.39, 0.49, 13.2, 3.69, 48.7, 31, 10, 3.1, 41.60, -0.51, 1.44, 310.46],
  '2026-11-27': [3.57, 2.81, 0.88, 23.1, 3.50, 80.9, 49, 20, 2.5, 41.35, -0.61, 1.45, 543.31],
  '2026-11-28': [2.84, 2.84, 0.76, 20.1, 2.84, 57.1, 30, 11, 2.7, 41.17, -0.42, 1.46, 472.75],
  '2026-11-29': [3.21, 2.41, 0.54, 14.8, 3.11, 46.1, 10, 10, 1.0, 41.23,  0.14, 1.46, 348.10],
  '2026-11-30': [3.13, 3.29, 0.99, 26.9, 3.14, 84.4, 25, 18, 1.4, 41.24,  0.04, 1.45, 632.69],
  '2026-12-01': [3.36, 2.67, 0.55, 16.9, 3.28, 55.5,  8, 11, 0.7, 41.34,  0.24, 1.45, 397.49],
  '2026-12-02': [3.42, 2.72, 0.54, 17.4, 3.34, 58.2, 18, 13, 1.4, 41.35,  0.03, 1.45, 409.25],
};
const KEYS = ['heatCop', 'waterCop', 'fokonap', 'totKwh', 'totCop', 'totOut', 'startsDay', 'hoursDay', 'perHour', 'minPerStart', 'change', 'startsPerHourTotal', 'cost'];
const DEC = [2, 2, 2, 1, 2, 1, 0, 0, 1, 2, 2, 2, 2];

let fail = 0, ok = 0;
const check = (label, got, exp, dec) => {
  const g = got === null ? null : Number(got.toFixed(dec));
  if (g === exp) { ok++; return; }
  fail++; console.log(`ELTÉR  ${label}: számolt ${g}, táblázat ${exp}`);
};
for (const [date, exp] of Object.entries(EXPECT)) {
  const r = rows.get(date);
  KEYS.forEach((k, i) => check(`${date} ${k}`, r[k], exp[i], DEC[i]));
}

// Patron napi különbség (11.28: 95−94 = 1)
check('11.28 patron fűtés napi', rows.get('2026-11-28').patronHeatDay, 1, 0);
check('12.01 patron fűtés napi', rows.get('2026-12-01').patronHeatDay, 0, 0);

// 48. hét (11.23–11.29) összesítő sorai
const week = summarize(['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29'].map(d => rows.get(d)));
const W = [
  ['össz fűtés kWh', week.sum.heatKwh, 100.2, 1], ['össz fűtés előáll.', week.sum.heatOut, 336.0, 1],
  ['össz víz kWh', week.sum.waterKwh, 13.1, 1], ['össz víz előáll.', week.sum.waterOut, 36.8, 1],
  ['össz fokonap', week.sum.fokonap, 4.2, 1], ['össz kWh', week.sum.totKwh, 113.3, 1], ['össz előáll.', week.sum.totOut, 372.8, 1],
  ['össz költség', week.sum.cost, 2665, 0], ['átlag benti', week.avg.tIn, 23.3, 1], ['átlag kinti', week.avg.tOut, 0.2, 1],
  ['átlag pára', week.avg.hum, 79.6, 1], ['átlag fűtés kWh', week.avg.heatKwh, 14.3, 1], ['átlag COP fűtés', week.avg.heatCop, 3.4, 1],
  ['átlag víz kWh', week.avg.waterKwh, 1.9, 1], ['átlag COP víz', week.avg.waterCop, 2.8, 1], ['átlag fokonap', week.avg.fokonap, 0.6, 1],
  ['átlag össz kWh', week.avg.totKwh, 16.19, 2], ['átlag COP össz', week.avg.totCop, 3.31, 2], ['átlag össz előáll.', week.avg.totOut, 53.26, 2],
  // A heti átlag üzemóra (11,00) itt nem ellenőrizhető: a 11.22-i nap hiányzik a mintából, így 11.23-nak nincs napi értéke.
];
for (const [label, got, exp, dec] of W) check('48. hét ' + label, got, exp, dec);

console.log(`\n${ok} egyezik, ${fail} eltér`);
process.exit(fail ? 1 : 0);
