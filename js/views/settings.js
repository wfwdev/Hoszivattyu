// Beállítások: áramár dátumtól, adatmentés (JSON), fiók, telepítési útmutató.
import { SETTINGS } from '../config.js';
import { todayStr, fmt, parseNum, isDate, esc } from '../util.js';
import { priceFor } from '../calc.js';
import { banners } from './common.js';

export function html(ctx) {
  const s = ctx.store;
  const today = todayStr();
  const current = priceFor(s.prices, today, SETTINGS.defaultPrice);
  const list = [...s.prices].reverse().map(p => `
    <li>
      <span>${p.validFrom === '2000-01-01' ? 'Kezdettől' : esc(p.validFrom.replace(/-/g, '.')) + '.-tól'}</span>
      <b>${fmt(p.price, 2)} Ft</b>
      <button class="link-danger" data-del="${esc(p.validFrom)}" aria-label="Törlés">✕</button>
    </li>`).join('');

  return `
  <h1>Beállítások</h1>
  ${banners(ctx)}
  <div class="card">
    <h2>Áramár</h2>
    <p style="margin:0 0 10px">Jelenleg: <b>${fmt(current, 2)} Ft/kWh</b>${s.prices.length ? '' : ' <span class="muted">(alapértelmezés)</span>'}</p>
    ${list ? `<ul class="plist">${list}</ul>` : ''}
    <form id="priceForm">
      <div class="two">
        <div><label for="validFrom">Érvényes ettől</label><input id="validFrom" type="date" name="validFrom" value="${s.prices.length ? today : '2000-01-01'}" required></div>
        <div><label for="price">Ft/kWh</label><input id="price" name="price" inputmode="decimal" required></div>
      </div>
      <button class="block" type="submit" style="margin-top:10px">Ár mentése</button>
    </form>
    <p class="muted" style="margin-bottom:0">Új ár csak az érvényesség napjától számít, a korábbi napok a régi árral maradnak.</p>
  </div>

  <div class="card">
    <h2>Adatmentés</h2>
    <p class="muted" style="margin-top:0">${s.days.size} rögzített nap. A mentés egy JSON-fájl az összes adattal.</p>
    <button class="block" id="exportBtn">Adatok letöltése (JSON)</button>
  </div>

  <div class="card">
    <h2>Telepítés a telefonra</h2>
    <ol class="steps">
      <li><b>iPhone (Safari):</b> Megosztás → „Főképernyőhöz adás”.</li>
      <li><b>Android (Chrome):</b> ⋮ menü → „Alkalmazás telepítése”.</li>
    </ol>
  </div>

  <div class="card">
    <h2>Fiók</h2>
    <p style="margin-top:0">${esc(s.user?.email || '')}</p>
    <button class="block" id="logoutBtn">${s.demo ? 'Demó adatok visszaállítása' : 'Kilépés'}</button>
  </div>`;
}

export function mount(root, ctx) {
  const s = ctx.store;
  root.querySelector('#priceForm').addEventListener('submit', e => {
    e.preventDefault();
    const f = e.target;
    const price = parseNum(f.price.value);
    if (!isDate(f.validFrom.value) || price === null || Number.isNaN(price) || price < 0) {
      ctx.toast('err', 'Adj meg érvényes dátumot és árat.');
      return ctx.go('#/settings');
    }
    ctx.toast('ok', 'Áramár mentve.');
    s.savePrice(f.validFrom.value, price);
  });
  root.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', () => {
    if (!confirm('Törlöd ezt az árat?')) return;
    ctx.toast('ok', 'Ár törölve.');
    s.deletePrice(b.dataset.del);
  }));
  root.querySelector('#exportBtn').addEventListener('click', () => {
    const data = {
      exportedAt: new Date().toISOString(),
      days: Object.fromEntries([...s.days].sort(([a], [b]) => a.localeCompare(b))),
      weeks: Object.fromEntries(s.weeks),
      prices: s.prices,
    };
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    a.download = `hoszivattyu-${todayStr()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  root.querySelector('#logoutBtn').addEventListener('click', () => {
    if (s.demo && !confirm('Visszaállítod a demó adatokat?')) return;
    s.signOut();
  });
}
