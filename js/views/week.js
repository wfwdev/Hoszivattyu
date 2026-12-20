// Heti áttekintés.
// Telefonon: összesítő (költség kiemelve, összevetés az előző héttel) + napok listája, legfrissebb felül,
// koppintásra lenyíló részletekkel. Nagy képernyőn: a táblázat összes oszlopa, szintén legfrissebb felül.
import { summarize, thermoEvents, thermoBetween } from '../calc.js';
import { addDays, todayStr, nowStr, fmtT, huDay, huWeekday, isoWeek, fmt, fmtSigned, esc } from '../util.js';
import { refreshPendingWeather } from '../weather.js';
import { banners, syncStatus } from './common.js';

export const wide = true;

// A lenyitott napok nyitva maradnak, ha a nézet adatváltozás miatt újrarajzolódik
const openDays = new Set();

/** Napi átlag a rögzített napokra – részleges hetek is összevethetők így */
function perDay(rows) {
  const r = rows.filter(m => m && m.totKwh !== null);
  if (!r.length) return null;
  const sum = k => r.reduce((s, m) => s + (m[k] ?? 0), 0);
  return { n: r.length, kwh: sum('totKwh') / r.length, cost: sum('cost') / r.length };
}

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

  // ---- Összevetés az előző héttel (napi átlag alapján) ----
  const cur = perDay(rows);
  const prev = perDay(Array.from({ length: 7 }, (_, i) => ctx.derived.get(addDays(ws, i - 7)) || null));
  let delta = '';
  if (cur && prev && prev.cost > 0) {
    const pct = (cur.cost / prev.cost - 1) * 100;
    const up = pct >= 0;
    delta = `<span class="chip ${up ? 'neg' : 'pos'}">${up ? '▲' : '▼'} ${fmt(Math.abs(pct), 0)}%</span> az előző héthez képest (napi ${fmt(prev.cost, 0)} Ft)`;
  }

  // ---- Napok: legfrissebb felül, jövőbeli napok nélkül ----
  const shown = dates.map((d, i) => [d, rows[i]]).filter(([d]) => d <= today).reverse();
  const maxKwh = Math.max(1, ...rows.filter(Boolean).map(m => m.totKwh ?? 0));

  const segText = t => t.segs.map(x => `${x.from}–${x.to} <b>${fmtT(x.v)}°</b>`).join(' · ');
  const weekThermo = thermoBetween(thermoEvents(ctx.store.changes), `${ws}T00:00`, [`${addDays(we, 1)}T00:00`, nowStr()].sort()[0]);

  const dayRow = (d, m) => {
    const name = d === today ? 'Ma' : huWeekday(d);
    const sub = `${huDay(d)}${m && m.tOut !== null ? ` · ${fmt(m.tOut)}°` : ''}`;
    if (!m) return `<a class="drow empty" href="#/day/${d}">
        <div class="dl"><b>${name}</b><span>${sub}</span></div>
        <div class="dmiss">Nincs adat · rögzítés ›</div></a>`;

    const det = [];
    const item = (label, value) => det.push(`<div><small>${label}</small><b>${value}</b></div>`);
    if (m.legacy && m.heatKwh === null && m.waterKwh === null) item('Fűtés / víz', 'bontás nélkül (régi adat)');
    else {
      item('Fűtés', m.heatKwh === null ? '–' : `${fmt(m.heatKwh)} kWh · COP ${fmt(m.heatCop, 2)}`);
      item('Melegvíz', m.waterKwh === null ? '–' : `${fmt(m.waterKwh)} kWh · COP ${fmt(m.waterCop, 2)}`);
    }
    item('Hőmérséklet', `${m.tIn !== null ? fmt(m.tIn) + '° bent' : '– bent'} · ${m.tOut !== null ? fmt(m.tOut) + '° kint' : '– kint'}`);
    item('Fokonap', fmt(m.fokonap, 2) + (m.fokonap !== null ? ' kWh/°C' : ''));
    if (m.thermoDay) det.push(`<div class="wide"><small>Termosztát${m.thermoDay.changed ? ` · átl. ${fmt(m.thermoDay.avg)} °C` : ''}</small><b>${segText(m.thermoDay)}</b></div>`);
    if (m.startsDay !== null) item(`Kapcsolás <span class="per">${m.readFrom ? `${m.readFrom.slice(11)} – ${m.readTo.slice(11)}${m.span > 1 ? ` (${m.span} nap)` : ''}` : ''}</span>`,
      `${m.startsDay} db · ${m.hoursDay} üzemóra${m.thermoRead ? ` · cél átl. ${fmt(m.thermoRead.avg)}°` : ''}`);
    if (m.perHour !== null || m.minPerStart !== null) item('Ritmus', `${fmt(m.perHour)} kapcs./óra · ${fmt(m.minPerStart, 2)} perc/kapcs.`);
    if (m.efficiency !== null) item('Hatékonyság', fmt(m.efficiency, 1) + '%');
    if (m.change !== null) item('Eltérés', `<span class="chip ${m.change >= 0 ? 'pos' : 'neg'}">${signedPct(m.change)}</span>`);
    if (m.patronHeatDay > 0 || m.patronWaterDay > 0) item('Patron', `+${fmt((m.patronHeatDay || 0) + (m.patronWaterDay || 0), 0)} kWh`);

    return `<details class="drow ${d === today ? 'today' : ''}" data-day="${d}" ${openDays.has(d) ? 'open' : ''}>
      <summary>
        <div class="dl"><b>${name}</b><span>${sub}</span></div>
        <div class="db"><div class="bar"><i style="width:${Math.round(((m.totKwh ?? 0) / maxKwh) * 100)}%"></i></div><span>${fmt(m.totKwh)} kWh</span></div>
        <div class="dr"><b>${m.cost === null ? '–' : fmt(m.cost, 0) + ' Ft'}</b><span>COP ${fmt(m.totCop, 2)}</span></div>
      </summary>
      <div class="dd">
        <div class="dgrid">${det.join('')}</div>
        ${m.note ? `<p class="dnote">${esc(m.note)}</p>` : ''}
        <a class="btn block" href="#/day/${d}">Szerkesztés</a>
      </div>
    </details>`;
  };

  // ---- Táblázat nagy képernyőre (legfrissebb felül) ----
  const td = (v, d = 1, cls = 'calc', suffix = '') => `<td class="${cls}">${v === null || v === undefined ? '' : fmt(v, d) + suffix}</td>`;
  const tdIn = (v, d = 1) => td(v, d, '');
  const tableRows = shown.map(([d, m]) => {
    if (!m) return `<tr class="${d === today ? 'today' : ''}"><td><a href="#/day/${d}">${huWeekday(d)}</a> <span class="muted">${huDay(d)}</span></td>${'<td></td>'.repeat(25)}</tr>`;
    return `<tr class="${d === today ? 'today' : ''}"><td><a href="#/day/${d}">${huWeekday(d)}</a> <span class="muted">${huDay(d)}</span></td>
      ${tdIn(m.tIn)}${td(m.tOut)}${td(m.hum, 0)}
      ${tdIn(m.heatKwh)}${tdIn(m.heatOut)}${td(m.heatCop, 2)}
      ${tdIn(m.waterKwh)}${tdIn(m.waterOut)}${td(m.waterCop, 2)}
      ${td(m.fokonap, 2)}${td(m.totKwh)}${td(m.totCop, 2)}${td(m.totOut)}
      ${tdIn(m.patronHeat, 0)}${tdIn(m.patronWater, 0)}
      ${tdIn(m.starts, 0)}${td(m.startsDay, 0)}${tdIn(m.hours, 0)}${td(m.hoursDay, 0)}
      ${td(m.perHour)}${td(m.minPerStart, 2)}
      <td class="${m.change === null ? 'calc' : m.change >= 0 ? 'pos' : 'neg'}">${m.change === null ? '' : fmt(m.change, 2) + '%'}</td>
      ${td(m.startsPerHourTotal, 2)}${td(m.cost, 2, 'calc', ' Ft')}${td(m.efficiency, 2, 'calc', '%')}</tr>`;
  }).join('');
  const sumRow = `<tr class="sum"><td>Heti össz</td><td></td><td></td><td></td>
    ${td(S.heatKwh, 1, '')}${td(S.heatOut, 1, '')}<td></td>${td(S.waterKwh, 1, '')}${td(S.waterOut, 1, '')}<td></td>
    ${td(S.fokonap, 1, '')}${td(S.totKwh, 1, '')}<td></td>${td(S.totOut, 1, '')}<td></td><td></td>
    <td></td>${td(S.startsDay, 0, '')}<td></td>${td(S.hoursDay, 0, '')}<td></td><td></td>
    ${td(S.change, 2, '', '%')}<td></td>${td(S.cost, 0, '', ' Ft')}<td></td></tr>`;
  const avgRow = `<tr class="sum"><td>Heti átlag</td>${td(A.tIn, 1, '')}${td(A.tOut, 1, '')}${td(A.hum, 1, '')}
    ${td(A.heatKwh, 1, '')}${td(A.heatOut, 1, '')}${td(A.heatCop, 2, '')}${td(A.waterKwh, 1, '')}${td(A.waterOut, 1, '')}${td(A.waterCop, 2, '')}
    ${td(A.fokonap, 2, '')}${td(A.totKwh, 2, '')}${td(A.totCop, 2, '')}${td(A.totOut, 2, '')}<td></td><td></td>
    <td></td>${td(A.startsDay, 2, '')}<td></td>${td(A.hoursDay, 2, '')}<td></td><td></td><td></td><td></td><td></td>${td(A.efficiency, 2, '', '%')}</tr>`;

  return `
  <div class="weekbar">
    <a class="btn iconbtn" href="#/week/${addDays(ws, -7)}" aria-label="Előző hét">‹</a>
    <div class="t"><b>${isoWeek(ws)}. hét</b><span>${huDay(ws)} – ${huDay(we)}</span></div>
    <a class="btn iconbtn" href="#/week/${addDays(ws, 7)}" aria-label="Következő hét">›</a>
  </div>
  ${banners(ctx)}${syncStatus(ctx)}
  ${inWeek ? `<div class="cta">${!ctx.derived.has(today) ? `<a class="btn primary" style="flex:1" href="#/day/${today}">+ Mai adatok</a>` : ''}<a class="btn" style="flex:1" href="#/change">Termosztát váltás</a></div>` : ''}

  <div class="card wsum">
    ${cur ? `
    <div class="hero">
      <small>Költség${cur.n < 7 ? ` · ${cur.n} nap` : ''}</small>
      <b>${fmt(S.cost, 0)} <i>Ft</i></b>
      <span>napi átlag ${fmt(cur.cost, 0)} Ft${delta ? `<br>${delta}` : ''}${weekThermo ? `<br>Termosztát: átl. ${fmt(weekThermo.avg)} °C${weekThermo.changed ? ` (${fmtT(weekThermo.min)}–${fmtT(weekThermo.max)} °C)` : ''}` : ''}</span>
    </div>
    <div class="kpi3">
      <div><small>Fogyasztás</small><b>${fmt(S.totKwh)} <i>kWh</i></b><span>${fmt(cur.kwh)} / nap</span></div>
      <div><small>Átlag COP</small><b>${fmt(A.totCop, 2)}</b><span>napi átlag</span></div>
      <div><small>Kint</small><b>${fmt(A.tOut)} <i>°C</i></b><span>heti átlag</span></div>
    </div>
    <details class="more">
      <summary>Részletek</summary>
      <div class="minis">
        <div><b>${fmt(S.heatKwh)}</b><small>kWh fűtés</small></div>
        <div><b>${fmt(S.waterKwh)}</b><small>kWh víz</small></div>
        <div><b>${fmt(A.fokonap, 2)}</b><small>átl. fokonap</small></div>
        <div><b>${fmt(S.startsDay, 0)}</b><small>kapcsolás</small></div>
        <div><b>${fmt(S.hoursDay, 0)}</b><small>üzemóra</small></div>
        <div><b>${signedPct(S.change)}</b><small>eltérés</small></div>
      </div>
    </details>` : `<p class="muted" style="margin:0">Erre a hétre még nincs adat.</p>`}
  </div>

  ${shown.length ? `<div class="card dlist">${shown.map(([d, m]) => dayRow(d, m)).join('')}</div>` : ''}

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
        <th>Kapcs. száma össz (óránként)</th><th>Kalkulált érték</th><th>Hatékonyság %</th>
      </tr></thead>
      <tbody>${tableRows}${sumRow}${avgRow}</tbody>
    </table>
  </div>

  <form class="card" id="weekForm">
    <details>
      <summary class="prog-sum"><h2 style="margin:0">Heti program</h2><span>${program !== null ? esc(program.split('\n')[0]) + ' …' : 'nincs rögzítve'}</span></summary>
      ${program !== null ? `<p class="program" style="margin-top:10px">${esc(program)}</p>` : ''}
      <textarea name="program" style="margin-top:10px" placeholder="${prevProgram ? '' : 'pl. +37/+32 - +5/+15, 10:00 Be…'}">${esc(prevProgram)}</textarea>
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
  root.querySelectorAll('details.drow').forEach(el => el.addEventListener('toggle', () => {
    if (el.open) openDays.add(el.dataset.day); else openDays.delete(el.dataset.day);
  }));
  refreshPendingWeather(ctx.store);
}
