// Beállítás-váltás: a termosztát (vagy más beállítás) módosításának rögzítése időponttal.
import { thermoEvents } from '../calc.js';
import { nowStr, huDay, fmtT as fmt, parseNum, esc } from '../util.js';
import { banners } from './common.js';

// Mentés után már a heti nézetre váltunk – ne rajzoljuk újra ezt (különben elnyelné az értesítést)
let leaving = false;
export const keepOnDataChange = () => leaving;

const fmtAt = at => `${huDay(at.slice(0, 10))} ${at.slice(11)}`;
/** Alapértelmezett időpont: most, 5 percre lefelé kerekítve */
const defaultAt = () => { const s = nowStr(); return s.slice(0, 14) + String(Math.floor(+s.slice(14) / 5) * 5).padStart(2, '0'); };

export function html(ctx) {
  leaving = false;
  const s = ctx.store;
  const events = thermoEvents(s.changes);
  const now = nowStr();
  const current = [...events].reverse().find(e => e.at <= now);
  // A legutóbb használt értékek gyorsgombnak (legfeljebb 5, a legfrissebb elöl)
  const recent = [...new Set([...events].reverse().map(e => e.v))].slice(0, 5);
  const list = [...s.changes.entries()].sort((a, b) => b[1].at.localeCompare(a[1].at)).slice(0, 30);

  return `
  <h1>Beállítás váltás</h1>
  ${banners(ctx)}
  ${current ? `<div class="card cur"><small>Termosztát jelenleg</small><b>${fmt(current.v)} °C</b><span>${fmtAt(current.at)} óta</span></div>` : ''}

  <form class="card" id="chForm" autocomplete="off">
    <div class="seg" role="radiogroup">
      <label><input type="radio" name="type" value="termosztat" checked><span>Termosztát</span></label>
      <label><input type="radio" name="type" value="egyeb"><span>Egyéb</span></label>
    </div>
    <div class="stack" style="margin-top:12px">
      <div><label for="at">Időpont</label><input id="at" name="at" type="datetime-local" value="${defaultAt()}" required></div>
      <div id="valNum">
        <label for="value">Új célhőmérséklet (°C)</label>
        <input id="value" name="value" inputmode="decimal" placeholder="pl. 24">
        ${recent.length ? `<div class="chips">${recent.map(v => `<button type="button" class="chipbtn" data-v="${v}">${fmt(v)} °C</button>`).join('')}</div>` : ''}
      </div>
      <div id="valTxt" hidden><label for="text">Mit állítottál át?</label><input id="text" name="text" placeholder="pl. fűtési görbe +36/+32, melegvíz 50 °C"></div>
      <div><label for="note">Megjegyzés (nem kötelező)</label><input id="note" name="note" placeholder="pl. éjszakai felfűtés"></div>
    </div>
    <div id="chErr"></div>
    <button class="primary block" type="submit">Váltás mentése</button>
  </form>

  ${list.length ? `<div class="card">
    <h2>Legutóbbi váltások</h2>
    <ul class="plist">${list.map(([id, c]) => `
      <li>
        <span><b style="margin:0">${esc(fmtAt(c.at))}</b><br><span class="muted">${c.type === 'termosztat' ? 'Termosztát' : 'Egyéb'}${c.note ? ' · ' + esc(c.note) : ''}</span></span>
        <b>${c.type === 'termosztat' ? fmt(c.value) + ' °C' : esc(c.value)}</b>
        <button class="link-danger" data-del="${esc(id)}" aria-label="Törlés">✕</button>
      </li>`).join('')}
    </ul></div>` : `<p class="muted">Még nincs rögzített váltás. Ha a mostani beállítást rögzíted kiindulásként, onnantól minden napnál látszik az idővonal.</p>`}`;
}

export function mount(root, ctx) {
  const s = ctx.store;
  const f = root.querySelector('#chForm');
  const sync = () => {
    const t = f.type.value;
    root.querySelector('#valNum').hidden = t !== 'termosztat';
    root.querySelector('#valTxt').hidden = t === 'termosztat';
  };
  f.querySelectorAll('input[name=type]').forEach(r => r.addEventListener('change', sync));
  root.querySelectorAll('.chipbtn').forEach(b => b.addEventListener('click', () => { f.value.value = b.dataset.v.replace('.', ','); }));

  f.addEventListener('submit', e => {
    e.preventDefault();
    const err = msg => { root.querySelector('#chErr').innerHTML = `<div class="msg err" style="margin:12px 0 0">${esc(msg)}</div>`; };
    const at = f.at.value.slice(0, 16);
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(at)) return err('Adj meg időpontot.');
    const type = f.type.value;
    let value;
    if (type === 'termosztat') {
      value = parseNum(f.value.value);
      if (value === null || Number.isNaN(value) || value < 5 || value > 35) return err('Adj meg érvényes hőmérsékletet (5–35 °C).');
    } else {
      value = f.text.value.trim();
      if (!value) return err('Írd be, mit állítottál át.');
    }
    leaving = true;
    ctx.toast('ok', `Váltás mentve: ${fmtAt(at)} – ${type === 'termosztat' ? fmt(value) + ' °C' : value}.`);
    s.saveChange({ at, type, value, note: f.note.value });
    ctx.go('#/home');
  });

  root.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', () => {
    if (!confirm('Törlöd ezt a váltást?')) return;
    ctx.toast('ok', 'Váltás törölve.');
    s.deleteChange(b.dataset.del);
  }));
}
