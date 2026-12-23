// Elemzés: grafikonok és havi összesítő a rögzített napokból.
// A Chart.js csak ezen a fülön töltődik be (CDN-ről, a service worker eltárolja).
import { summarize, linfit, thermoEvents, thermoBetween } from '../calc.js';
import { addDays, todayStr, nowStr, huDay, fmt, fmtT, fmtSigned, esc } from '../util.js';
import { banners } from './common.js';

export const wide = true;
const CHART_URL = 'https://cdn.jsdelivr.net/npm/chart.js@4.6.3/dist/chart.umd.min.js';
const RANGES = [['14', '14 nap'], ['30', '30 nap'], ['90', '90 nap'], ['all', 'Mind']];
let range = '30';
const GROUPS = [['use', 'Fogyasztás'], ['eff', 'Hatásfok'], ['run', 'Működés']];
let group = 'use';
const charts = [];

function loadChart() {
  if (window.Chart) return Promise.resolve(window.Chart);
  return new Promise((ok, fail) => {
    const s = document.createElement('script');
    s.src = CHART_URL;
    s.onload = () => ok(window.Chart);
    s.onerror = () => fail(new Error('A grafikonkönyvtár nem töltődött be.'));
    document.head.appendChild(s);
  });
}

function collect(ctx) {
  const today = todayStr();
  const all = [...ctx.derived.keys()].sort();
  const first = all[0];
  if (!first) return null;
  const from = range === 'all' ? first : [addDays(today, -(Number(range) - 1)), first].sort().pop();
  const dates = [];
  for (let d = from; d <= today; d = addDays(d, 1)) dates.push(d);
  const rows = dates.map(d => ctx.derived.get(d) || null);
  const got = rows.filter(Boolean);
  const S = summarize(got);
  const thermo = thermoBetween(thermoEvents(ctx.store.changes), `${from}T00:00`, nowStr());

  // Fűtési fogyasztás a kinti hőmérséklet függvényében (csak a fűtés/víz bontással rögzített napok)
  const scHeat = got.filter(m => m.heatKwh !== null && m.tOut !== null && !m.legacy)
    .map(m => ({ x: m.tOut, y: m.heatKwh, d: huDay(m.date) }));
  const fit = linfit(scHeat);

  // Havi összesítő (teljes idő)
  const months = new Map();
  for (const m of ctx.derived.values()) {
    const k = m.date.slice(0, 7);
    if (!months.has(k)) months.set(k, []);
    months.get(k).push(m);
  }
  const monthRows = [...months.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([k, list]) => {
    const s = summarize(list);
    return { k, n: list.length, legacy: list.some(m => m.legacy), ...s };
  });

  return { from, today, dates, rows, got, S, thermo, scHeat, fit, monthRows };
}

const MONTHS = ['január', 'február', 'március', 'április', 'május', 'június', 'július', 'augusztus', 'szeptember', 'október', 'november', 'december'];

export function html(ctx) {
  const D = collect(ctx);
  const chips = `<div class="chips dchips">${RANGES.map(([k, l]) => `<button class="chipbtn ${k === range ? 'on' : ''}" data-r="${k}">${l}</button>`).join('')}</div>`;
  if (!D || !D.got.length) return `<h1>Elemzés</h1>${banners(ctx)}${chips}<div class="card muted">Ebben az időszakban nincs rögzített nap.</div>`;
  const { S, thermo, fit, got } = D;
  const nDays = got.filter(m => m.totKwh !== null).length;

  const box = (id, title, sub, extra = '', cls = '') => `
    <div class="card chart ${cls}"><h2 class="ct">${title}</h2><p class="sub">${sub}</p>
      <div class="box"><canvas id="${id}"></canvas></div>${extra}</div>`;

  let insight = '<p class="insight">A trendhez legalább 5 nap kell fűtés/víz bontással és kinti hőmérséklettel.</p>';
  if (fit && fit.b < 0) {
    insight = `<p class="insight">Minden 1 °C-kal hidegebb nap kb. <b>${fmt(-fit.b)} kWh</b>-val több fűtési áramot visz.
      0 °C-os napon várhatóan <b>${fmt(fit.a)} kWh</b>, −5 °C-on <b>${fmt(fit.a - 5 * fit.b)} kWh</b>.</p>`;
  }

  const months = `<div class="card span2">
      <h2 class="ct">Havi összesítő</h2><p class="sub">Teljes rögzített időszak</p>
      <div class="tw"><table class="mt">
        <thead><tr><th>Hónap</th><th>Nap</th><th>Fogyasztás</th><th>Ebből fűtés</th><th>Ebből víz</th><th>COP</th><th>Költség</th><th>Kint átl.</th><th>Fokonap átl.</th></tr></thead>
        <tbody>${D.monthRows.map(r => `<tr>
          <td>${r.k.slice(0, 4)}. ${MONTHS[Number(r.k.slice(5)) - 1]}${r.legacy ? ' *' : ''}</td><td>${r.n}</td>
          <td>${fmt(r.sum.totKwh)} kWh</td><td>${fmt(r.sum.heatKwh)}</td><td>${fmt(r.sum.waterKwh)}</td>
          <td>${fmt(r.avg.totCopWeighted, 2)}</td><td>${fmt(r.sum.cost, 0)} Ft</td><td>${fmt(r.avg.tOut)} °C</td><td>${fmt(r.avg.fokonap, 2)}</td></tr>`).join('')}
        </tbody></table></div>
      ${D.monthRows.some(r => r.legacy) ? '<p class="muted" style="margin-bottom:0">* A hónap elején még nem volt fűtés/víz bontás, ezért a fűtés és a víz összege kevesebb az összesnél.</p>' : ''}
    </div>`;

  return `
  <div class="dhead"><h1>Elemzés</h1>${chips}</div>
  ${banners(ctx)}
  <div class="kgrid">
    <div class="card k"><small>Költség · ${nDays} nap</small><b>${fmt(S.sum.cost, 0)} <i>Ft</i></b><span>napi ${fmt(nDays ? S.sum.cost / nDays : null, 0)} Ft</span></div>
    <div class="card k"><small>Fogyasztás</small><b>${fmt(S.sum.totKwh, 0)} <i>kWh</i></b><span>${fmt(S.sum.totOut, 0)} kWh hőt adott le</span></div>
    <div class="card k"><small>Időszaki COP</small><b>${fmt(S.avg.totCopWeighted, 2)}</b><span>leadott hő / felvett áram</span></div>
    <div class="card k"><small>Kint átlag</small><b>${fmt(S.avg.tOut)} <i>°C</i></b><span>${thermo ? `termosztát átl. ${fmt(thermo.avg)} °C` : 'termosztát: nincs adat'}</span></div>
  </div>
  <div class="seg g3">${GROUPS.map(([k, l]) => `<button type="button" data-g="${k}" class="${k === group ? 'on' : ''}">${l}</button>`).join('')}</div>
  <div class="cgrid">
    ${group !== 'use' ? '' : `
    ${box('cEnergy', 'Napi fogyasztás', 'kWh, fűtés és melegvíz', '', 'span2')}
    ${box('cScatter', 'Fűtés és kinti hőmérséklet', 'Egy pont = egy nap · fűtési kWh a napi kinti átlag függvényében', insight)}
    ${box('cCost', 'Napi költség', 'Ft')}
    ${months}`}
    ${group !== 'eff' ? '' : `
    ${box('cCop', 'COP naponta', 'Leadott hő / felvett áram')}
    ${box('cFok', 'Fokonap', 'Fűtési kWh / (benti + |kinti|) – kisebb = kevesebb áram ugyanakkora hőmérséklet-különbséghez')}
    ${box('cEff', 'Hatékonyság', '%, a táblázat képlete szerint')}`}
    ${group !== 'run' ? '' : `
    ${box('cTemp', 'Hőmérsékletek', 'Kinti átlag, benti átlag és a termosztát napi átlaga, °C')}
    ${box('cCyc', 'Kompresszor-kapcsolások', 'Kapcsolás / üzemóra – kisebb = ritkább ki-be kapcsolás')}
    `}
  </div>`;
}

export async function mount(root, ctx) {
  root.querySelectorAll('[data-g]').forEach(b => b.addEventListener('click', () => { group = b.dataset.g; ctx.go('#/dash'); }));
  root.querySelectorAll('[data-r]').forEach(b => b.addEventListener('click', () => { range = b.dataset.r; ctx.go('#/dash'); }));
  const D = collect(ctx);
  if (!D || !D.got.length) return;

  let Chart;
  try { Chart = await loadChart(); } catch (e) {
    root.querySelectorAll('.box').forEach(b => { b.innerHTML = `<p class="muted">${esc(e.message)} Ellenőrizd az internetkapcsolatot.</p>`; });
    return;
  }
  if (!root.querySelector('canvas')) return; // közben elnavigáltunk
  charts.splice(0).forEach(c => c.destroy());

  const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const C = { heat: css('--c1'), water: css('--c2'), cop: css('--c3'), out: css('--c4'), inn: css('--c5'), thermo: css('--c6'),
              grey: css('--text-3'), grid: css('--border'), text: css('--text-2'), surface: css('--surface') };
  const alpha = (hex, a) => hex + Math.round(a * 255).toString(16).padStart(2, '0');
  const hu = (v, d = 1) => v == null ? '–' : v.toLocaleString('hu-HU', { minimumFractionDigits: d, maximumFractionDigits: d });

  Chart.defaults.font.family = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  Chart.defaults.font.size = 11;
  Chart.defaults.color = C.text;
  Chart.defaults.maintainAspectRatio = false;
  Chart.defaults.animation = false;
  Object.assign(Chart.defaults.plugins.legend.labels, { boxWidth: 10, boxHeight: 10, useBorderRadius: true, borderRadius: 3 });
  Chart.defaults.plugins.tooltip.padding = 8;

  const labels = D.dates.map(d => d.slice(5).replace('-', '.') + '.');
  const R = D.rows;
  const ser = (k, f = v => v) => R.map(m => (m && m[k] !== null && m[k] !== undefined ? f(m[k]) : null));
  const many = labels.length > 45;
  const axisX = { grid: { display: false }, border: { color: C.grid }, ticks: { maxTicksLimit: 8, maxRotation: 0, autoSkip: true } };
  const axisY = (unit, dec = 0, extra = {}) => ({ grid: { color: C.grid }, border: { display: false }, ...extra,
    ticks: { maxTicksLimit: 5, callback: v => hu(v, dec) + (unit ? ' ' + unit : '') } });
  const line = (label, data, color, extra = {}) => ({ type: 'line', label, data, borderColor: color, backgroundColor: color, borderWidth: 2,
    pointRadius: many ? 0 : 2.5, pointHoverRadius: 5, pointHoverBorderWidth: 2, pointHoverBorderColor: C.surface, tension: 0.25, spanGaps: false, ...extra });
  const bar = (label, data, color, stack) => ({ label, data, backgroundColor: color, stack, borderRadius: 4, borderSkipped: 'bottom',
    borderColor: C.surface, borderWidth: { top: 0, left: 0, right: 0, bottom: 2 } });
  const tip = (unit, dec = 1) => ({ callbacks: { label: c => ` ${c.dataset.label}: ${hu(c.parsed.y, dec)}${unit ? ' ' + unit : ''}` } });
  const make = (id, cfg) => { const el = root.querySelector('#' + id); if (el) charts.push(new Chart(el, cfg)); };
  const idx = { mode: 'index', intersect: false };

  // 1. Napi fogyasztás: fűtés + víz egymásra, a bontás nélküli régi napok külön
  make('cEnergy', { type: 'bar', data: { labels, datasets: [
    bar('Fűtés', R.map(m => m && !m.legacy ? m.heatKwh : null), C.heat, 'e'),
    bar('Melegvíz', R.map(m => m && !m.legacy ? m.waterKwh : null), C.water, 'e'),
    bar('Bontás nélkül', R.map(m => m && m.legacy ? m.totKwh : null), alpha(C.grey, 0.6), 'e'),
  ].filter(ds => ds.data.some(v => v !== null)) },
  options: { interaction: idx, plugins: { legend: { position: 'top', align: 'end' }, tooltip: { ...tip('kWh'),
    footer: items => { const m = R[items[0].dataIndex]; return m ? `Összesen ${hu(m.totKwh)} kWh · COP ${hu(m.totCop, 2)}` : ''; } } },
    scales: { x: { ...axisX, stacked: true }, y: { ...axisY('kWh'), stacked: true } } } });

  // 2. Szórás: fűtési kWh vs kinti hőmérséklet + trend
  const scDs = [{ label: 'Napok', data: D.scHeat, backgroundColor: alpha(C.heat, 0.85), borderColor: C.surface, borderWidth: 1.5, pointRadius: 5, pointHoverRadius: 7 }];
  if (D.fit) scDs.push({ type: 'line', label: 'Trend', data: [{ x: D.fit.x1, y: D.fit.a + D.fit.b * D.fit.x1 }, { x: D.fit.x2, y: D.fit.a + D.fit.b * D.fit.x2 }],
    borderColor: C.grey, borderDash: [5, 4], borderWidth: 1.5, pointRadius: 0, pointHoverRadius: 0 });
  make('cScatter', { type: 'scatter', data: { datasets: scDs }, options: { plugins: { legend: { display: false },
    tooltip: { filter: i => i.datasetIndex === 0, displayColors: false, callbacks: { title: i => i[0].raw.d, label: c => `${hu(c.parsed.x)} °C → ${hu(c.parsed.y)} kWh` } } },
    scales: { x: { type: 'linear', grid: { color: C.grid }, border: { display: false }, title: { display: true, text: 'kinti átlag (°C)' }, ticks: { maxTicksLimit: 6, callback: v => hu(v, 0) } },
              y: axisY('kWh') } } });

  // 3. COP
  make('cCop', { type: 'line', data: { labels, datasets: [line('Összesen', ser('totCop'), C.cop), line('Fűtés', ser('heatCop'), C.heat, { borderDash: [4, 3] })] },
    options: { interaction: idx, plugins: { legend: { position: 'top', align: 'end' }, tooltip: tip('', 2) }, scales: { x: axisX, y: axisY('', 1) } } });

  // 4. Hőmérsékletek: kint, bent, termosztát (napi időarányos átlag)
  make('cTemp', { type: 'line', data: { labels, datasets: [
    line('Kint', ser('tOut'), C.out), line('Bent', ser('tIn'), C.inn),
    line('Termosztát', R.map(m => m?.thermoDay ? Math.round(m.thermoDay.avg * 10) / 10 : null), C.thermo, { borderDash: [5, 4], stepped: false }),
  ] }, options: { interaction: idx, plugins: { legend: { position: 'top', align: 'end' }, tooltip: tip('°C') }, scales: { x: axisX, y: axisY('°C') } } });

  // 5–7. Egysoros grafikonok
  const single = (id, label, data, color, unit, dec, extra = {}) => make(id, { type: 'line', data: { labels, datasets: [line(label, data, color)] },
    options: { interaction: idx, plugins: { legend: { display: false }, tooltip: { displayColors: false, ...tip(unit, dec) } }, scales: { x: axisX, y: axisY(unit, dec === 2 ? 1 : 0, extra) } } });
  single('cFok', 'Fokonap', ser('fokonap'), C.heat, 'kWh/°C', 2);
  single('cCyc', 'Kapcsolás / óra', ser('perHour'), C.thermo, '', 2, { suggestedMin: 0 });
  single('cEff', 'Hatékonyság', ser('efficiency'), C.cop, '%', 1, { suggestedMax: 100 });

  // 8. Költség
  make('cCost', { type: 'bar', data: { labels, datasets: [bar('Költség', ser('cost'), C.heat)] },
    options: { interaction: idx, plugins: { legend: { display: false }, tooltip: { displayColors: false, ...tip('Ft', 0) } }, scales: { x: axisX, y: axisY('Ft') } } });
}
