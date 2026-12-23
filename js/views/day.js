// Napi rögzítés: kézzel beírt mezők, automatikus kinti időjárás, élő számolt értékek, ellenőrzés mentés előtt.
import { deriveAll } from '../calc.js';
import { SETTINGS } from '../config.js';
import { addDays, todayStr, nowStr, fmtT, mondayOf, huDay, huWeekday, fmt, fmtSigned, parseNum, toInput, esc } from '../util.js';
import { fetchDayWeather } from '../weather.js';
import { banners } from './common.js';

let dirty = false;
let leaving = false; // mentés/törlés után már a heti nézetre váltunk – ne rajzoljuk újra ezt
export const isDirty = () => dirty;
export const keepOnDataChange = () => dirty || leaving;

// [mező, címke, segédszöveg, mértékegység, billentyűzet]
const SECTIONS = [
  ['Hőmérséklet', null, [
    ['tIn', 'Benti átlag', 'termosztát', '°C', 'decimal'],
    ['tOut', 'Kinti átlag', null, '°C', 'decimal'],
    ['hum', 'Páratartalom', 'kinti', '%', 'decimal'],
  ]],
  ['Fűtés', 'heatCop', [
    ['heatKwh', 'Fogyasztás', null, 'kWh', 'decimal'],
    ['heatOut', 'Előállítás', null, 'kWh', 'decimal'],
  ]],
  ['Melegvíz', 'waterCop', [
    ['waterKwh', 'Fogyasztás', null, 'kWh', 'decimal'],
    ['waterOut', 'Előállítás', null, 'kWh', 'decimal'],
  ]],
  ['Számlálók (összesített)', 'readAt', [
    ['starts', 'Be/Ki számláló', 'prev', '', 'numeric'],
    ['hours', 'Üzemóra', 'prev', 'óra', 'numeric'],
    ['patronHeat', 'Patron – fűtés', 'prev', 'kWh', 'decimal'],
    ['patronWater', 'Patron – víz', 'prev', 'kWh', 'decimal'],
  ]],
];
const NUM_FIELDS = SECTIONS.flatMap(s => s[2].map(f => f[0]));

/** Az adott nap előtti utolsó ismert érték mezőnként (segédszöveghez és előtöltéshez) */
function lastBefore(days, date, field) {
  let best = null;
  for (const [d, r] of days) if (d < date && r[field] !== null && r[field] !== undefined && (!best || d > best.d)) best = { d, v: r[field] };
  return best;
}
function firstAfter(days, date, field) {
  let best = null;
  for (const [d, r] of days) if (d > date && r[field] !== null && r[field] !== undefined && (!best || d < best.d)) best = { d, v: r[field] };
  return best;
}

export function html(ctx, date) {
  dirty = false;
  leaving = false;
  const s = ctx.store;
  const today = todayStr();
  const rec = s.days.get(date) || null;

  // Új napnál a benti hőmérséklet és a patron-számlálók az előző napi értékkel töltődnek elő (ritkán változnak)
  const val = f => {
    if (rec) return toInput(rec[f]);
    if (['tIn', 'patronHeat', 'patronWater'].includes(f)) return toInput(lastBefore(s.days, date, f)?.v);
    return '';
  };

  const row = ([f, label, help, unit, mode]) => {
    let sub = help && help !== 'prev' ? help : '';
    if (help === 'prev') { const p = lastBefore(s.days, date, f); sub = p ? `előző (${huDay(p.d)}): ${fmt(p.v, 0)}` : 'nincs korábbi adat'; }
    return `<div class="row">
      <label for="f-${f}">${label}${sub ? `<small>${esc(sub)}</small>` : ''}</label>
      <div class="in"><input id="f-${f}" name="${f}" inputmode="${mode}" value="${val(f)}" autocomplete="off"><span>${unit}</span></div>
    </div>`;
  };

  const sections = SECTIONS.map(([title, live, fields]) => `
    <div class="card">
      <div class="sec-h"><h2>${title}</h2>${live === 'readAt'
        ? `<label class="live" style="display:flex;align-items:center;gap:6px">leolvasva <input type="time" name="readAt" value="${esc(rec?.readAt || SETTINGS.readTime)}" style="width:auto;padding:4px 6px;font-size:15px"></label>`
        : live ? `<span class="live">COP <b id="live-${live}">–</b></span>` : ''}</div>
      ${fields.map(row).join('')}
      ${title === 'Hőmérséklet' ? `<div class="wx"><span id="wxStatus"></span><button type="button" class="link" id="wxBtn">↻ Automatikus</button></div>` : ''}
    </div>`).join('');

  return `
  <div class="daypick">
    <a class="btn iconbtn" href="#/day/${addDays(date, -1)}" data-nav aria-label="Előző nap">‹</a>
    <label>
      <b>${date === today ? 'Ma' : huWeekday(date)}, ${huDay(date)}</b>
      <span>${rec ? 'Rögzítve – szerkesztés' : 'Új bejegyzés'}</span>
      <input type="date" id="datePick" value="${date}" max="${today}">
    </label>
    <a class="btn iconbtn" href="#/day/${addDays(date, 1)}" data-nav aria-label="Következő nap">›</a>
  </div>
  ${banners(ctx)}
  <div id="formErr"></div>
  <form id="dayForm" autocomplete="off" novalidate>
    ${sections}
    <div class="card">
      <div class="sec-h"><h2>Termosztát</h2><a class="live" href="#/change">+ váltás</a></div>
      <p id="thermoLine" class="muted" style="margin:0"></p>
    </div>
    <div class="card">
      <h2>Számolt értékek</h2>
      ${rec?.totKwh != null || rec?.totOut != null ? `<p class="muted" style="margin:0 0 10px">Importált nap: az összesen-értéket a táblázatból vette át (${fmt(rec.totKwh)} kWh / ${fmt(rec.totOut)} kWh). Ha a fűtés vagy a víz mezőit módosítod, onnantól azok összegével számol.</p>` : ''}
      <div class="preview">
        <div><small>Összes fogyasztás</small><b id="p-totKwh">–</b></div>
        <div><small>COP összesen</small><b id="p-totCop">–</b></div>
        <div><small>Költség</small><b id="p-cost">–</b></div>
        <div><small>Fokonap</small><b id="p-fokonap">–</b></div>
        <div><small>Napi kapcsolás</small><b id="p-startsDay">–</b></div>
        <div><small>Napi üzemóra</small><b id="p-hoursDay">–</b></div>
        <div><small>Kapcs. / óra</small><b id="p-perHour">–</b></div>
        <div><small>Perc / kapcs.</small><b id="p-minPerStart">–</b></div>
        <div><small>Eltérés</small><b id="p-change">–</b></div>
        <div><small>Hatékonyság</small><b id="p-efficiency">–</b></div>
      </div>
    </div>
    <div class="card">
      <h2>Megjegyzés</h2>
      <input name="note" maxlength="300" value="${esc(rec?.note || '')}" placeholder="pl. leolvasztás, beállítás változott">
    </div>
    <button class="primary block" type="submit">Mentés</button>
    ${rec ? `<div style="text-align:center"><button class="link-danger" type="button" id="delBtn">Nap törlése</button></div>` : ''}
  </form>`;
}

export function mount(root, ctx, date) {
  const s = ctx.store;
  const form = root.querySelector('#dayForm');
  const rec = s.days.get(date) || null;
  const $ = id => root.querySelector(id);
  const wxStatus = $('#wxStatus');

  // ---- Időjárás ----
  let wxExtra = rec && rec.wxAuto ? { tOutMin: rec.tOutMin ?? null, tOutMax: rec.tOutMax ?? null, wxFull: !!rec.wxFull, wxAt: rec.wxAt ?? null } : {};
  let manualWx = rec ? rec.wxAuto === false && rec.tOut !== null && rec.tOut !== undefined : false;
  const showWx = text => { wxStatus.textContent = text; };
  const describeWx = () => manualWx
    ? showWx('Kézzel megadva')
    : form.tOut.value
      ? showWx(`Automatikus · Open-Meteo${wxExtra.tOutMin != null ? ` · ${fmt(wxExtra.tOutMin)}…${fmt(wxExtra.tOutMax)} °C` : ''}${wxExtra.wxFull === false ? ' · a nap végén frissül' : ''}`)
      : showWx('');
  async function loadWx() {
    showWx('Időjárás lekérése…');
    try {
      const wx = await fetchDayWeather(date);
      if (manualWx) return describeWx();
      form.tOut.value = toInput(wx.tOut);
      form.hum.value = toInput(wx.hum);
      wxExtra = { tOutMin: wx.tOutMin, tOutMax: wx.tOutMax, wxFull: wx.wxFull, wxAt: wx.wxAt };
      describeWx();
      update();
    } catch (e) {
      showWx('Nem sikerült lekérni – írd be kézzel, vagy próbáld újra.');
    }
  }
  ['tOut', 'hum'].forEach(f => form[f].addEventListener('input', () => { manualWx = true; describeWx(); }));
  $('#wxBtn').addEventListener('click', () => { manualWx = false; loadWx(); });
  if (!manualWx && (!rec || rec.tOut === null || rec.tOut === undefined)) loadWx(); else describeWx();

  // ---- Űrlap → rekord ----
  function collect() {
    const data = { note: form.note.value.trim(), readAt: form.readAt.value && form.readAt.value !== SETTINGS.readTime ? form.readAt.value : null };
    const bad = [];
    for (const f of NUM_FIELDS) {
      const v = parseNum(form[f].value);
      form[f].classList.toggle('bad', Number.isNaN(v));
      if (Number.isNaN(v)) bad.push(f);
      data[f] = Number.isNaN(v) ? null : v;
    }
    // Importált napok külön beírt összesen-értéke megmarad, amíg a fűtés/víz mezőkön nem változtatsz
    if (rec?.totKwh != null && data.heatKwh === (rec.heatKwh ?? null) && data.waterKwh === (rec.waterKwh ?? null)) data.totKwh = rec.totKwh;
    if (rec?.totOut != null && data.heatOut === (rec.heatOut ?? null) && data.waterOut === (rec.waterOut ?? null)) data.totOut = rec.totOut;
    Object.assign(data, manualWx
      ? { wxAuto: data.tOut === null ? null : false, tOutMin: null, tOutMax: null, wxFull: null, wxAt: null }
      : { wxAuto: data.tOut === null ? null : true, ...wxExtra });
    return { data, bad };
  }

  // ---- Élő számolás: ugyanazzal a kóddal, mint a heti nézet ----
  function update() {
    const { data } = collect();
    const tmp = new Map(s.days);
    tmp.set(date, data);
    const m = deriveAll(tmp, s.prices, SETTINGS.defaultPrice, { changes: s.changes, readTime: SETTINGS.readTime, now: nowStr() }).get(date);
    const set = (id, v) => { const el = $(id); if (el) el.textContent = v; };
    const th = m.thermoDay;
    $('#thermoLine').innerHTML = th
      ? th.segs.map(x => `${x.from}–${x.to}: <b>${fmtT(x.v)} °C</b>`).join(' · ') + (th.changed ? ` · átl. ${fmt(th.avg)} °C` : '')
        + (m.thermoRead && m.readFrom ? `<br>Leolvasási időszak (${huDay(m.readFrom.slice(0, 10))} ${m.readFrom.slice(11)} – ${m.readTo.slice(11)}): átl. ${fmt(m.thermoRead.avg)} °C` : '')
      : 'Nincs rögzített termosztát-beállítás erre a napra. A Váltás fülön tudod megadni.';
    set('#live-heatCop', fmt(m.heatCop, 2));
    set('#live-waterCop', fmt(m.waterCop, 2));
    set('#p-totKwh', m.totKwh === null ? '–' : fmt(m.totKwh) + ' kWh');
    set('#p-totCop', fmt(m.totCop, 2));
    set('#p-cost', m.cost === null ? '–' : fmt(m.cost, 0) + ' Ft');
    set('#p-fokonap', fmt(m.fokonap, 2));
    set('#p-startsDay', m.startsDay === null ? '–' : String(m.startsDay));
    set('#p-hoursDay', m.hoursDay === null ? '–' : String(m.hoursDay));
    set('#p-perHour', fmt(m.perHour));
    set('#p-minPerStart', fmt(m.minPerStart, 2));
    set('#p-change', m.change === null ? '–' : fmtSigned(m.change) + '%');
    set('#p-efficiency', m.efficiency === null ? '–' : fmt(m.efficiency, 1) + '%');
    form.starts.classList.toggle('bad', m.startsDay !== null && m.startsDay < 0);
    form.hours.classList.toggle('bad', m.hoursDay !== null && m.hoursDay < 0);
  }
  form.addEventListener('input', () => { dirty = true; update(); });
  update();

  // ---- Navigáció félig kitöltött űrlapról ----
  const leaveOk = () => !dirty || confirm('A módosítások nincsenek mentve. Biztosan elhagyod?');
  root.querySelectorAll('[data-nav]').forEach(a => a.addEventListener('click', e => { if (!leaveOk()) e.preventDefault(); else dirty = false; }));
  $('#datePick').addEventListener('change', e => {
    if (!e.target.value) return;
    if (leaveOk()) { dirty = false; ctx.go(`#/day/${e.target.value}`); } else e.target.value = date;
  });

  // ---- Mentés ----
  const showErr = msg => { $('#formErr').innerHTML = msg ? `<div class="msg err">${esc(msg)}</div>` : ''; if (msg) window.scrollTo(0, 0); };
  form.addEventListener('submit', e => {
    e.preventDefault();
    const { data, bad } = collect();
    if (bad.length) return showErr('Néhány mezőben nem szám szerepel (pirossal jelölve).');
    if (NUM_FIELDS.every(f => data[f] === null)) return showErr('Nincs kitöltött adat.');
    // A számlálók nem csökkenhetnek, és nem lehetnek nagyobbak egy későbbi napénál
    for (const [f, label] of [['starts', 'Be/Ki számláló'], ['hours', 'Üzemóra'], ['patronHeat', 'Patron – fűtés'], ['patronWater', 'Patron – víz']]) {
      if (data[f] === null) continue;
      const p = lastBefore(s.days, date, f), nx = firstAfter(s.days, date, f);
      if (p && data[f] < p.v) return showErr(`${label}: kisebb, mint az előző rögzített érték (${huDay(p.d)}: ${fmt(p.v, 0)}).`);
      if (nx && data[f] > nx.v) return showErr(`${label}: nagyobb, mint a következő rögzített érték (${huDay(nx.d)}: ${fmt(nx.v, 0)}).`);
    }
    dirty = false;
    leaving = true;
    ctx.toast('ok', `${huDay(date)} mentve.`);
    s.saveDay(date, data);
    ctx.go(`#/week/${mondayOf(date)}`);
  });

  $('#delBtn')?.addEventListener('click', () => {
    if (!confirm(`Biztosan törlöd: ${huDay(date)}?`)) return;
    dirty = false;
    leaving = true;
    ctx.toast('ok', `${huDay(date)} törölve.`);
    s.deleteDay(date);
    ctx.go(`#/week/${mondayOf(date)}`);
  });
}
