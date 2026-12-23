// Irányítópult (főoldal): egy pillantásra megmutatja, rendben megy-e a gép, mi a jelenlegi beállítás,
// és mire lehet számítani. A részletek a Napló és az Elemzés fülön vannak.
import { normalFor, thermoEvents, priceFor, summarize } from '../calc.js';
import { SETTINGS } from '../config.js';
import { addDays, todayStr, nowStr, huDay, huWeekday, fmt, fmtT, esc } from '../util.js';
import { fetchNow, fetchDayWeather, refreshPendingWeather } from '../weather.js';
import { banners, syncStatus } from './common.js';

export const wide = true;

// A három műszer: melyik irány a jó, és hogyan nevezzük, ha rosszabb a megszokottnál
const GAUGES = [
  { key: 'totKwh', label: 'Fogyasztás', unit: 'kWh', dec: 1, lowGood: true, bad: 'többet fogyasztott' },
  { key: 'totCop', label: 'COP', unit: '', dec: 2, lowGood: false, bad: 'gyengébb volt a COP' },
  { key: 'perHour', label: 'Kapcsolás / óra', unit: '', dec: 1, lowGood: true, bad: 'sűrűbben kapcsolt ki-be' },
];

/** A nap értékét a hasonló hőmérsékletű napokhoz méri. state: 'ok' | 'good' | 'bad' | null */
function judge(g, m, all) {
  const v = m[g.key];
  const others = all.filter(x => x.date !== m.date);
  const nrm = v === null || m.tOut === null ? null : normalFor(others, g.key, m.tOut);
  if (!nrm) return { v, nrm: null, state: null };
  const dev = (v - nrm.value) * (g.lowGood ? 1 : -1); // pozitív = rosszabb
  return { v, nrm, state: dev > nrm.sd ? 'bad' : dev < -nrm.sd ? 'good' : 'ok' };
}
const STATE_TEXT = { ok: 'megszokott', good: 'jobb a szokásosnál', bad: 'rosszabb a szokásosnál' };

/** Félkör műszer: halvány ív = a saját tartományod, vastag sáv = megszokott, pötty = a nap értéke */
function gauge(g, j, all) {
  const vals = all.map(x => x[g.key]).filter(v => v !== null);
  let lo = Math.min(...vals, j.v), hi = Math.max(...vals, j.v);
  if (g.key === 'perHour') lo = 0;
  if (hi - lo < 1e-6) hi = lo + 1;
  const pos = v => Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
  const pt = (p, r = 42) => { const a = Math.PI * (1 - p); return `${(50 + r * Math.cos(a)).toFixed(2)} ${(50 - r * Math.sin(a)).toFixed(2)}`; };
  const arc = (a, b) => `M ${pt(a)} A 42 42 0 0 1 ${pt(b)}`;
  const band = j.nrm ? `<path class="g-band" d="${arc(pos(j.nrm.value - j.nrm.sd), pos(j.nrm.value + j.nrm.sd))}"/>` : '';
  const [cx, cy] = pt(pos(j.v)).split(' ');
  return `<div class="gauge ${j.state || ''}">
    <div class="g-name">${g.label}</div>
    <svg viewBox="0 0 100 58" aria-hidden="true"><path class="g-track" d="${arc(0, 1)}"/>${band}<circle class="g-dot" cx="${cx}" cy="${cy}" r="6"/></svg>
    <div class="g-val">${fmt(j.v, g.dec)}${g.unit ? ` <i>${g.unit}</i>` : ''}</div>
    <div class="g-state">${j.state ? STATE_TEXT[j.state] : 'még nincs mihez mérni'}</div>
    ${j.nrm ? `<div class="g-norm">szokásos: ${fmt(Math.max(0, j.nrm.value), g.dec)}</div>` : ''}
  </div>`;
}

function statusCard(last, judged) {
  const bad = judged.filter(x => x.j.state === 'bad');
  const patron = (last.patronHeatDay || 0) + (last.patronWaterDay || 0);
  const known = judged.some(x => x.j.state);
  const reasons = bad.map(x => x.g.bad);
  if (patron > 0) reasons.push(`bekapcsolt az elektromos patron (${fmt(patron, 0)} kWh)`);
  const day = `${huWeekday(last.date).toLowerCase()}, ${huDay(last.date)}`;
  const warn = reasons.length > 0;
  const title = warn ? 'Érdemes ránézni' : known ? 'Rendben megy' : 'Gyűlnek az adatok';
  const text = warn
    ? `${reasons.join(', ')}${bad.length ? ' a hasonló hőmérsékletű napokhoz képest' : ''}.`
    : known ? 'A fogyasztás, a COP és a kapcsolások is a megszokott szinten vannak vagy jobbak.'
      : 'Az értékeléshez legalább 8 rögzített nap kell kinti hőmérséklettel.';
  const icon = warn ? '<path d="M12 7v6M12 16.5v.5"/>' : '<path d="M7 12.5l3.5 3.5L17 9"/>';
  return `<section class="card st ${warn ? 'warn' : known ? 'ok' : ''}">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icon}</svg>
    <div><b>${title}</b><p>${esc(text.charAt(0).toUpperCase() + text.slice(1))}</p><small>Utolsó rögzített nap: ${day}</small></div>
  </section>`;
}

export function html(ctx) {
  const s = ctx.store;
  const today = todayStr(), now = nowStr();
  const all = [...ctx.derived.values()].filter(m => m.totKwh !== null);
  const last = all[all.length - 1];
  const head = `<header class="hh"><div><h1>Irányítópult</h1><span>${huWeekday(today)}, ${huDay(today)}</span></div></header>${banners(ctx)}${syncStatus(ctx)}`;
  if (!last) return `${head}<div class="card"><p style="margin-top:0">Még nincs rögzített nap.</p><a class="btn primary block" href="#/day/${today}">Első nap rögzítése</a></div>`;

  // ---- Rögzítés: a kimaradt napok (legfeljebb két hétre vissza) ----
  const missing = [];
  for (let d = addDays(today, -14); d < today; d = addDays(d, 1)) if (d > all[0].date && ctx.derived.get(d)?.totKwh == null) missing.push(d);
  const todayDone = ctx.derived.get(today)?.totKwh != null;
  const recBtn = missing.length
    ? `<a class="btn primary" href="#/day/${missing[0]}"><span>${huDay(missing[0])} rögzítése<small>${missing.length === 1 ? '1 nap hiányzik' : `${missing.length} nap hiányzik`}</small></span></a>`
    : `<a class="btn ${todayDone ? '' : 'primary'}" href="#/day/${today}"><span>${todayDone ? 'Mai adatok módosítása' : 'Mai adatok rögzítése'}</span></a>`;

  // ---- Jelenlegi beállítás ----
  const evs = thermoEvents(s.changes);
  const th = evs.filter(e => e.at <= now).pop();
  const next = evs.find(e => e.at > now && e.v !== th?.v);
  const curve = [...s.changes.values()].filter(c => c.type === 'egyeb' && c.at <= now && /görbe/i.test(c.value || ''))
    .sort((a, b) => a.at.localeCompare(b.at)).pop();
  const lastIn = [...all].reverse().find(m => m.tIn !== null);

  // ---- Műszerek ----
  const judged = GAUGES.map(g => ({ g, j: judge(g, last, all) }));

  // ---- Hónap: eddigi költség és becslés a hónap végére ----
  const month = today.slice(0, 7);
  const mRows = all.filter(m => m.date.startsWith(month));
  const mSum = summarize(mRows).sum;
  const [y, mo] = month.split('-').map(Number);
  const mDays = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  const mAvg = mRows.length ? mSum.cost / mRows.length : null;
  const mName = new Date(Date.UTC(y, mo - 1, 1)).toLocaleDateString('hu-HU', { month: 'long', timeZone: 'UTC' });

  // ---- Utolsó 7 nap ----
  const week = Array.from({ length: 7 }, (_, i) => addDays(last.date, i - 6)).map(d => [d, ctx.derived.get(d) || null]);
  const maxCost = Math.max(1, ...week.map(([, m]) => m?.cost ?? 0));
  const bars = week.map(([d, m]) => `<a href="#/day/${d}" class="wb" aria-label="${huDay(d)}: ${m?.cost == null ? 'nincs adat' : fmt(m.cost, 0) + ' Ft'}">
      <span>${m?.cost == null ? '–' : fmt(m.cost, 0)}</span><i style="height:${Math.round(((m?.cost ?? 0) / maxCost) * 78)}px"></i><small>${{ Szerda: 'Sze', Csütörtök: 'Cs', Szombat: 'Szo' }[huWeekday(d)] || huWeekday(d)[0]}</small></a>`).join('');

  return `${head}
  <div class="home">
    <div class="hcol">
      ${statusCard(last, judged)}
      <section class="card now">
        <h2>Most</h2>
        <div class="ngrid">
          <div><small>Kint</small><b id="nowT">–</b><span id="nowH">&nbsp;</span></div>
          <div><small>Bent</small><b>${lastIn ? fmtT(lastIn.tIn) + '°' : '–'}</b><span>${lastIn ? huDay(lastIn.date) : ''}</span></div>
          <div><small>Termosztát</small><b>${th ? fmtT(th.v) + '°' : '–'}</b><span>${next ? `${next.at.slice(11)}-tól ${fmtT(next.v)}°` : th ? `${th.at.slice(0, 10) === today ? '' : huDay(th.at.slice(0, 10)) + ' '}${th.at.slice(11)} óta` : 'nincs megadva'}</span></div>
        </div>
        ${curve ? `<p class="curve">${esc(curve.value)}<span>${huDay(curve.at.slice(0, 10))} óta</span></p>` : ''}
      </section>
      <div class="acts">${recBtn}<a class="btn" href="#/change"><span>Beállítás váltás</span></a></div>
    </div>
    <div class="hcol">
      <section class="card">
        <div class="hsec"><h2>${huWeekday(last.date)}, ${huDay(last.date)}</h2><a href="#/week/${last.date}">Napló ›</a></div>
        <div class="gauges">${judged.map(x => gauge(x.g, x.j, all)).join('')}</div>
        <p class="legend">A vastag sáv a megszokott tartomány ${last.tOut !== null ? `${fmt(last.tOut)} °C-os` : 'hasonló'} napokon, a pötty az aznapi érték.</p>
      </section>
      <section class="card next">
        <h2>Holnap várható</h2>
        <div id="tomorrow"><p class="muted">Előrejelzés lekérése…</p></div>
      </section>
    </div>
    <div class="hcol">
      <section class="card">
        <div class="hsec"><h2>${esc(mName)}</h2><a href="#/dash">Elemzés ›</a></div>
        <div class="mcost"><b>${fmt(mSum.cost, 0)} <i>Ft</i></b><span>${mRows.length} rögzített nap · napi ${fmt(mAvg, 0)} Ft</span></div>
        ${mAvg !== null ? `<div class="mbar"><i style="width:${Math.round((mRows.length / mDays) * 100)}%"></i></div>
        <p class="legend">Ezzel az átlaggal a teljes hónap kb. <b>${fmt(Math.round((mAvg * mDays) / 100) * 100, 0)} Ft</b> lesz.</p>` : ''}
      </section>
      <section class="card"><h2>Napi költség, Ft</h2><div class="wbars">${bars}</div></section>
    </div>
  </div>`;
}

export function mount(root, ctx) {
  const all = [...ctx.derived.values()].filter(m => m.totKwh !== null);
  refreshPendingWeather(ctx.store);
  if (!all.length) return;

  fetchNow().then(w => {
    const el = root.querySelector('#nowT');
    if (!el) return;
    el.textContent = `${fmt(w.t)}°`;
    root.querySelector('#nowH').textContent = `${fmt(w.h, 0)}% pára`;
  }).catch(() => { const el = root.querySelector('#nowH'); if (el) el.textContent = 'nem elérhető'; });

  const tm = addDays(todayStr(), 1);
  fetchDayWeather(tm).then(w => {
    const el = root.querySelector('#tomorrow');
    if (!el) return;
    const kwh = normalFor(all, 'totKwh', w.tOut);
    const price = priceFor(ctx.store.prices, tm, SETTINGS.defaultPrice);
    el.innerHTML = `<div class="ngrid">
      <div><small>Kinti átlag</small><b>${fmt(w.tOut)}°</b><span>${fmt(w.tOutMin, 0)}° … ${fmt(w.tOutMax, 0)}°</span></div>
      <div><small>Fogyasztás</small><b>${kwh ? '~' + fmt(kwh.value, 0) : '–'}</b><span>kWh${kwh ? ` (±${fmt(kwh.sd, 0)})` : ''}</span></div>
      <div><small>Költség</small><b>${kwh ? '~' + fmt(kwh.value * price, 0) : '–'}</b><span>Ft</span></div></div>`;
  }).catch(() => { const el = root.querySelector('#tomorrow'); if (el) el.innerHTML = '<p class="muted">Az előrejelzés most nem érhető el.</p>'; });
}
