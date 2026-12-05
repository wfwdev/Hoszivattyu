// Heti áttekintés: összesítő, napkártyák (telefon), teljes táblázat (nagy képernyő), heti program.
import { summarize } from '../calc.js';
import { addDays, todayStr, huDay, huWeekday, isoWeek, fmt, fmtSigned, esc } from '../util.js';
import { refreshPendingWeather } from '../weather.js';
import { banners, syncStatus } from './common.js';

export const wide = true;

export function html(ctx, ws) {
  const today = todayStr();
  const dates = Array.from({ length: 7 }, (_, i) => addDays(ws, i));
  const we = dates[6];
  const rows = dates.map(d => ctx.derived.get(d) || null);
  const { sum: S, avg: A } = summarize(rows.filter(Boolean));
  const inWeek = today >= ws && today <= we;
  const program = ctx.store.weeks.get(ws)?.program ?? null;
  const prevProgram = program ?? [...ctx.store.weeks.entries()].filter(([id]) => id < ws).sort().pop()?.[1]?.program ?? '';

  const signedPct = v => v === null ? '–' : fmtSigned(v) + '%';

  const card = (d, m) => {
    const isToday = d === today;
    const head = `<div class="day-h"><span class="n">${isToday ? 'Ma' : huWeekday(d)}</span><span class="d">${huDay(d)}</span>
      <span class="t">${m && m.tIn !== null ? fmt(m.tIn) + '° bent · ' : ''}${m && m.tOut !== null ? fmt(m.tOut) + '° kint' : ''}</span></div>`;
    if (!m) return `<a class="day ${isToday ? 'today' : ''}" href="#/day/${d}">${head}
      <div class="empty">${d <= today ? 'Nincs adat – koppints a rögzítéshez' : 'Nincs adat'}</div></a>`;
    const foot = [];
    if (m.startsDay !== null) foot.push(`${m.startsDay} kapcs. · ${m.hoursDay} óra${m.span > 1 ? ` (${m.span} nap)` : ''}`);
    if (m.perHour !== null) foot.push(`${fmt(m.perHour)}/óra`);
    if (m.minPerStart !== null) foot.push(`${fmt(m.minPerStart, 2)} perc/kapcs.`);
    if (m.change !== null) foot.push(`<span class="chip ${m.change >= 0 ? 'pos' : 'neg'}">${signedPct(m.change)}</span>`);
    if (m.patronHeatDay > 0 || m.patronWaterDay > 0) foot.push(`patron +${fmt((m.patronHeatDay || 0) + (m.patronWaterDay || 0), 0)} kWh`);
    return `<a class="day ${isToday ? 'today' : ''}" href="#/day/${d}">${head}
      <div class="day3">
        <div><b>${fmt(m.totKwh)}</b><small>kWh összesen</small></div>
        <div><b>${fmt(m.totCop, 2)}</b><small>COP</small></div>
        <div><b>${fmt(m.cost, 0)}</b><small>Ft</small></div>
      </div>
      <div class="day-s">
        <div>Fűtés <b>${fmt(m.heatKwh)}</b> · ${fmt(m.heatCop, 2)}</div>
        <div>Víz <b>${fmt(m.waterKwh)}</b> · ${fmt(m.waterCop, 2)}</div>
        <div>Fokonap <b>${fmt(m.fokonap, 2)}</b></div>
      </div>
      ${foot.length ? `<div class="day-f">${foot.map(x => `<span>${x}</span>`).join('')}</div>` : ''}
      ${m.note ? `<div class="note">${esc(m.note)}</div>` : ''}</a>`;
  };

  const td = (v, d = 1, cls = 'calc', suffix = '') => `<td class="${cls}">${v === null || v === undefined ? '' : fmt(v, d) + suffix}</td>`;
  const tdIn = (v, d = 1) => td(v, d, '');
  const tableRows = dates.map((d, i) => {
    const m = rows[i];
    if (!m) return `<tr class="${d === today ? 'today' : ''}"><td><a href="#/day/${d}">${huWeekday(d)}</a> <span class="muted">${huDay(d)}</span></td>${'<td></td>'.repeat(24)}</tr>`;
    return `<tr class="${d === today ? 'today' : ''}"><td><a href="#/day/${d}">${huWeekday(d)}</a> <span class="muted">${huDay(d)}</span></td>
      ${tdIn(m.tIn)}${td(m.tOut)}${td(m.hum, 0)}
      ${tdIn(m.heatKwh)}${tdIn(m.heatOut)}${td(m.heatCop, 2)}
      ${tdIn(m.waterKwh)}${tdIn(m.waterOut)}${td(m.waterCop, 2)}
      ${td(m.fokonap, 2)}${td(m.totKwh)}${td(m.totCop, 2)}${td(m.totOut)}
      ${tdIn(m.patronHeat, 0)}${tdIn(m.patronWater, 0)}
      ${tdIn(m.starts, 0)}${td(m.startsDay, 0)}${tdIn(m.hours, 0)}${td(m.hoursDay, 0)}
      ${td(m.perHour)}${td(m.minPerStart, 2)}
      <td class="${m.change === null ? 'calc' : m.change >= 0 ? 'pos' : 'neg'}">${m.change === null ? '' : fmt(m.change, 2) + '%'}</td>
      ${td(m.startsPerHourTotal, 2)}${td(m.cost, 2, 'calc', ' Ft')}</tr>`;
  }).join('');
  const sumRow = `<tr class="sum"><td>Heti össz</td><td></td><td></td><td></td>
    ${td(S.heatKwh, 1, '')}${td(S.heatOut, 1, '')}<td></td>${td(S.waterKwh, 1, '')}${td(S.waterOut, 1, '')}<td></td>
    ${td(S.fokonap, 1, '')}${td(S.totKwh, 1, '')}<td></td>${td(S.totOut, 1, '')}<td></td><td></td>
    <td></td>${td(S.startsDay, 0, '')}<td></td>${td(S.hoursDay, 0, '')}<td></td><td></td>
    ${td(S.change, 2, '', '%')}<td></td>${td(S.cost, 0, '', ' Ft')}</tr>`;
  const avgRow = `<tr class="sum"><td>Heti átlag</td>${td(A.tIn, 1, '')}${td(A.tOut, 1, '')}${td(A.hum, 1, '')}
    ${td(A.heatKwh, 1, '')}${td(A.heatOut, 1, '')}${td(A.heatCop, 2, '')}${td(A.waterKwh, 1, '')}${td(A.waterOut, 1, '')}${td(A.waterCop, 2, '')}
    ${td(A.fokonap, 2, '')}${td(A.totKwh, 2, '')}${td(A.totCop, 2, '')}${td(A.totOut, 2, '')}<td></td><td></td>
    <td></td>${td(A.startsDay, 2, '')}<td></td>${td(A.hoursDay, 2, '')}<td></td><td></td><td></td><td></td><td></td></tr>`;

  return `
  <div class="weekbar">
    <a class="btn iconbtn" href="#/week/${addDays(ws, -7)}" aria-label="Előző hét">‹</a>
    <div class="t"><b>${isoWeek(ws)}. hét</b><span>${huDay(ws)} – ${huDay(we)}</span></div>
    <a class="btn iconbtn" href="#/week/${addDays(ws, 7)}" aria-label="Következő hét">›</a>
  </div>
  ${banners(ctx)}${syncStatus(ctx)}
  ${inWeek && !ctx.derived.has(today) ? `<div class="cta"><a class="btn primary block" href="#/day/${today}">+ Mai adatok rögzítése</a></div>` : ''}

  <div class="card kpis-card">
    <div class="kpis">
      <div class="kpi"><small>Fogyasztás (fűtés + víz)</small><b>${fmt(S.totKwh)}<i>kWh</i></b></div>
      <div class="kpi"><small>Költség</small><b>${fmt(S.cost, 0)}<i>Ft</i></b></div>
      <div class="kpi"><small>Átlag COP</small><b>${fmt(A.totCop, 2)}</b></div>
      <div class="kpi"><small>Kinti átlag</small><b>${fmt(A.tOut)}<i>°C</i></b></div>
    </div>
    <div class="minis">
      <div><b>${fmt(S.heatKwh)}</b><small>kWh fűtés</small></div>
      <div><b>${fmt(S.waterKwh)}</b><small>kWh víz</small></div>
      <div><b>${fmt(A.fokonap, 2)}</b><small>átl. fokonap</small></div>
      <div><b>${fmt(S.startsDay, 0)}</b><small>kapcsolás</small></div>
      <div><b>${fmt(S.hoursDay, 0)}</b><small>üzemóra</small></div>
      <div><b>${signedPct(S.change)}</b><small>eltérés</small></div>
    </div>
  </div>

  <div class="days">${dates.map((d, i) => card(d, rows[i])).join('')}</div>

  <div class="card table-wrap">
    <table>
      <thead><tr>
        <th>Nap</th><th>Benti átl. (°C)</th><th>Kinti átl. (°C)</th><th>Pára (%)</th>
        <th>Fűtés (kWh)</th><th>Fűtés előáll. (kWh)</th><th>COP fűtés</th>
        <th>Víz (kWh)</th><th>Víz előáll. (kWh)</th><th>COP víz</th>
        <th>Fokonap (kWh/°C)</th><th>Össz (kWh)</th><th>COP össz</th><th>Össz előáll. (kWh)</th>
        <th>Patron fűtés (kWh)</th><th>Patron víz (kWh)</th>
        <th>Be/Ki össz</th><th>Be/Ki napi</th><th>Üzemóra össz</th><th>Üzemóra napi</th>
        <th>Kompr. kapcs. (óránként)</th><th>Kompr. kapcs. (össz, perc)</th><th>Százalékos eltérés</th>
        <th>Kapcs. száma össz (óránként)</th><th>Kalkulált érték</th>
      </tr></thead>
      <tbody>${tableRows}${sumRow}${avgRow}</tbody>
    </table>
  </div>

  <form class="card" id="weekForm">
    <h2>Heti program</h2>
    ${program !== null ? `<p class="program">${esc(program)}</p>` : `<p class="muted" style="margin:0">Erre a hétre nincs rögzítve.</p>`}
    <details>
      <summary>${program !== null ? 'Szerkesztés' : prevProgram ? 'Rögzítés (az előző heti előtöltve)' : 'Rögzítés'}</summary>
      <textarea name="program" style="margin-top:10px">${esc(prevProgram)}</textarea>
      <button class="primary block" type="submit" style="margin-top:10px">Program mentése</button>
    </details>
  </form>`;
}

export function mount(root, ctx, ws) {
  root.querySelector('#weekForm').addEventListener('submit', e => {
    e.preventDefault();
    ctx.toast('ok', 'Heti program mentve.');
    ctx.store.saveWeek(ws, e.target.program.value.replace(/\r\n/g, '\n').trim());
  });
  refreshPendingWeather(ctx.store);
}
