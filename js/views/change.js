// Beállítás-váltás: a termosztát (vagy más beállítás) módosításának rögzítése időponttal.
import { thermoEvents, programs } from '../calc.js';
import { nowStr, todayStr, addDays, huDay, fmtT as fmt, parseNum, esc } from '../util.js';
import { banners } from './common.js';

// Mentés után már a heti nézetre váltunk – ne rajzoljuk újra ezt (különben elnyelné az értesítést)
let leaving = false;
let dirty = false; // félig kitöltött űrlap
export const isDirty = () => dirty;
export const keepOnDataChange = () => leaving || dirty;

const fmtAt = at => `${huDay(at.slice(0, 10))} ${at.slice(11)}`;
/** Alapértelmezett időpont: most, 5 percre lefelé kerekítve */
const defaultAt = () => { const s = nowStr(); return s.slice(0, 14) + String(Math.floor(+s.slice(14) / 5) * 5).padStart(2, '0'); };

const slotText = v => v.map(x => `${x.t} <b>${fmt(x.v)}°</b>`).join(' · ');
const slotRow = x => `<div class="slot"><input type="time" value="${x.t}" aria-label="Időpont" required>
  <div class="deg"><input inputmode="decimal" value="${x.v === '' ? '' : fmt(x.v)}" aria-label="Hőmérséklet, °C" required><span>°C</span></div>
  <button type="button" class="link-danger" data-rmslot aria-label="Időpont törlése">✕</button></div>`;

function programCard(s, now) {
  const all = programs(s.changes);
  const act = all.filter(p => p.at <= now).pop();
  const active = act?.value.length ? act : null;
  const coming = all.find(p => p.at > now && p.value.length);
  // Kiindulás: a mostani program, különben a szokásos nappali/éjszakai beállítás
  const base = coming || active;
  const slots = base ? base.value : [{ t: '08:00', v: 24 }, { t: '20:00', v: 22 }];
  // Első programnál az utolsó kézi váltás utáni naptól indul, így a kimaradt napokat is kitölti
  const lastManual = [...s.changes.values()].filter(c => c.type === 'termosztat').map(c => c.at.slice(0, 10)).sort().pop();
  const from = !all.length && lastManual && lastManual < todayStr() ? addDays(lastManual, 1) : todayStr();
  return `<form class="card" id="prForm" autocomplete="off">
    <h2>Napi program</h2>
    ${active ? `<p class="prog">${slotText(active.value)}</p><p class="muted" style="margin:0">Minden nap ismétlődik ${huDay(active.at.slice(0, 10))} óta.</p>` : ''}
    ${coming ? `<p class="prog">${slotText(coming.value)}</p><p class="muted" style="margin:0">${huDay(coming.at.slice(0, 10))} naptól indul.</p>` : ''}
    ${!base ? '<p class="muted" style="margin:0">Add meg egyszer, és minden nap magától ismétlődik. Kézi váltást csak akkor kell beírnod, ha eltérsz tőle.</p>' : ''}
    <details ${base ? '' : 'open'}>
      <summary>${base ? 'Módosítás' : 'Program megadása'}</summary>
      <div id="slots" style="margin-top:10px">${slots.map(slotRow).join('')}</div>
      <button type="button" class="link" id="addSlot">+ Időpont hozzáadása</button>
      <div class="stack" style="margin-top:8px"><div><label for="prFrom">Érvényes ettől a naptól</label><input id="prFrom" type="date" value="${from}" required></div></div>
      <div id="prErr"></div>
      <button class="primary block" type="submit">Program mentése</button>
      ${active ? '<button class="link-danger block" type="button" id="prStop">Program leállítása</button>' : ''}
    </details>
  </form>`;
}

export function html(ctx) {
  leaving = false;
  dirty = false;
  const s = ctx.store;
  const events = thermoEvents(s.changes);
  const now = nowStr();
  const current = [...events].reverse().find(e => e.at <= now);
  // A legutóbb használt értékek gyorsgombnak (legfeljebb 5, a legfrissebb elöl)
  const next = events.find(e => e.at > now && e.v !== current?.v);
  const recent = [...new Set(events.filter(e => e.at <= now).reverse().map(e => e.v))].slice(0, 5);
  const list = [...s.changes.entries()].sort((a, b) => b[1].at.localeCompare(a[1].at)).slice(0, 30);

  const row = ([id, c]) => `
      <li>
        <span><b style="margin:0">${esc(fmtAt(c.at))}</b><br><span class="muted">${c.type === 'termosztat' ? 'Termosztát' : c.type === 'program' ? 'Napi program' : 'Egyéb'}${c.note ? ' · ' + esc(c.note) : ''}</span></span>
        <b>${c.type === 'termosztat' ? fmt(c.value) + ' °C' : c.type === 'program' ? (c.value.length ? c.value.map(x => `${x.t} ${fmt(x.v)}°`).join('<br>') : 'leállítva') : esc(c.value)}</b>
        <button class="link-danger" data-del="${esc(id)}" aria-label="Törlés">✕</button>
      </li>`;

  return `
  <h1>Beállítás váltás</h1>
  ${banners(ctx)}
  ${current ? `<div class="card cur"><small>Termosztát jelenleg</small><b>${fmt(current.v)} °C</b><span>${fmtAt(current.at)} óta${next ? ` · ${fmtAt(next.at)}-tól ${fmt(next.v)} °C` : ''}</span></div>` : ''}

  ${programCard(s, now)}

  <form class="card" id="chForm" autocomplete="off">
    <h2>Egyszeri váltás</h2>
    <div class="seg" role="radiogroup">
      <label><input type="radio" name="type" value="termosztat" checked><span>Termosztát</span></label>
      <label><input type="radio" name="type" value="egyeb"><span>Egyéb</span></label>
    </div>
    <div class="stack" style="margin-top:12px">
      <div><label for="at">Időpont</label><input id="at" name="at" type="datetime-local" value="${defaultAt()}" required></div>
      <div id="valNum">
        <label for="value">Új célhőmérséklet (°C)</label>
        <input id="value" name="value" inputmode="decimal" placeholder="pl. 24">
        ${programs(s.changes).some(p => p.value.length) ? '<p class="muted" style="margin:6px 0 0">A következő programváltásig érvényes.</p>' : ''}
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
    <ul class="plist chl">${list.slice(0, 5).map(row).join('')}</ul>
    ${list.length > 5 ? `<details><summary>Korábbiak (${list.length - 5})</summary><ul class="plist chl">${list.slice(5).map(row).join('')}</ul></details>` : ''}
    </div>` : `<p class="muted">Még nincs rögzített váltás. Ha a mostani beállítást rögzíted kiindulásként, onnantól minden napnál látszik az idővonal.</p>`}`;
}

const markDirty = e => { if (e.target.closest('#prForm, #chForm')) dirty = true; };

export function mount(root, ctx) {
  const s = ctx.store;
  const f = root.querySelector('#chForm');
  root.addEventListener('input', markDirty);

  // ---- Napi program ----
  const pf = root.querySelector('#prForm'), slotsEl = root.querySelector('#slots');
  root.querySelector('#addSlot').addEventListener('click', () => { dirty = true; slotsEl.insertAdjacentHTML('beforeend', slotRow({ t: '', v: '' })); });
  slotsEl.addEventListener('click', e => { if (e.target.closest('[data-rmslot]')) { dirty = true; e.target.closest('.slot').remove(); } });
  pf.addEventListener('submit', e => {
    e.preventDefault();
    const err = msg => { root.querySelector('#prErr').innerHTML = `<div class="msg err">${esc(msg)}</div>`; };
    const value = [...slotsEl.querySelectorAll('.slot')].map(r => { const [t, v] = r.querySelectorAll('input'); return { t: t.value.slice(0, 5), v: parseNum(v.value) }; });
    const from = root.querySelector('#prFrom').value;
    if (!value.length) return err('Adj meg legalább egy időpontot.');
    if (value.some(x => !x.t || x.v === null || Number.isNaN(x.v) || x.v < 5 || x.v > 35)) return err('Minden sorban kell időpont és hőmérséklet (5–35 °C).');
    if (new Set(value.map(x => x.t)).size !== value.length) return err('Két sorban ugyanaz az időpont szerepel.');
    if (!from) return err('Adj meg kezdőnapot.');
    dirty = false; leaving = true;
    ctx.toast('ok', `Napi program mentve, ${huDay(from)} naptól érvényes.`);
    s.saveChange({ at: `${from}T00:00`, type: 'program', value });
    ctx.go('#/home');
  });
  root.querySelector('#prStop')?.addEventListener('click', () => {
    if (!confirm('Leállítod a napi programot? A mostani hőmérséklet marad érvényben, amíg újat nem adsz meg.')) return;
    dirty = false;
    ctx.toast('ok', 'Napi program leállítva.');
    s.saveChange({ at: nowStr(), type: 'program', value: [] });
  });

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
    dirty = false; leaving = true;
    ctx.toast('ok', `Váltás mentve: ${fmtAt(at)} – ${type === 'termosztat' ? fmt(value) + ' °C' : value}.`);
    s.saveChange({ at, type, value, note: f.note.value });
    ctx.go('#/home');
  });

  root.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', () => {
    if (!confirm('Törlöd ezt a bejegyzést?')) return;
    dirty = false;
    ctx.toast('ok', 'Törölve.');
    s.deleteChange(b.dataset.del);
  }));
}
