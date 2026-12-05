// A táblázat 2026.11.23–12.02 közötti sorai – a demó mód kezdőadatai és a számítási teszt alapja.
// [dátum, benti, kinti, pára, fűtés kWh, fűtés előáll., víz kWh, víz előáll., patron fűtés, patron víz, Be/Ki össz, üzemóra össz]
const ROWS = [
  ['2026-11-23', 23,   1.0, 68.17, 12.1, 38.4, 1.8, 4.6, null, null, 3204, 2234],
  ['2026-11-24', 23,   1.5, 62.25, 15.1, 51.4, 1.6, 4.5, null, null, 3206, 2244],
  ['2026-11-25', 23,  -1.3, 88.46,  9.3, 34.9, 2.2, 6.2, null, null, 3233, 2253],
  ['2026-11-26', 23,   0.4, 96.25, 11.4, 42.6, 1.8, 6.1, null, null, 3264, 2263],
  ['2026-11-27', 23.5, -0.5, 90,   21.0, 75.0, 2.1, 5.9,   94,    1, 3313, 2283],
  ['2026-11-28', 23.5,  0.5, 72,   18.2, 51.7, 1.9, 5.4,   95,    1, 3343, 2294],
  ['2026-11-29', 24,   -0.1, 80,   13.1, 42.0, 1.7, 4.1,   96,    1, 3353, 2304],
  ['2026-11-30', 24,   -1.4, 82,   25.2, 78.8, 1.7, 5.6,   97,    1, 3378, 2322],
  ['2026-12-01', 23.5, -3.8, 78,   15.1, 50.7, 1.8, 4.8,   97,    1, 3386, 2333],
  ['2026-12-02', 23.5, -5.3, 85,   15.6, 53.3, 1.8, 4.9,   97,    1, 3404, 2346],
];

export const SEED_DAYS = ROWS.map(([date, tIn, tOut, hum, heatKwh, heatOut, waterKwh, waterOut, patronHeat, patronWater, starts, hours]) =>
  ({ date, tIn, tOut, hum, wxAuto: false, heatKwh, heatOut, waterKwh, waterOut, patronHeat, patronWater, starts, hours, note: '' }));

const PROG = t => `+37/+32 - +5/+15\n10:00 Be\n10:00 - ${t} fok\n13:00-15:00 víz 48 fok + ${t} fok\n15:00 - ${t} fok\n20:00 Ki`;
export const SEED_WEEKS = [
  { id: '2026-11-23', program: PROG(23) },
  { id: '2026-11-30', program: PROG(23) },
];
export const SEED_PRICES = [{ validFrom: '2000-01-01', price: 23.52 }];
