// Belépési pont: adatréteg kiválasztása, útválasztás (#/home, #/week, #/day, #/change, #/dash, #/settings), újrarajzolás adatváltozáskor.
import { firebaseConfig, SETTINGS } from './config.js';
import { deriveAll } from './calc.js';
import { todayStr, nowStr, mondayOf, isDate } from './util.js';
import { initUpdates, justUpdated } from './update.js';
import * as loginView from './views/login.js';
import * as homeView from './views/home.js';
import * as weekView from './views/week.js';
import * as dayView from './views/day.js';
import * as settingsView from './views/settings.js';
import * as changeView from './views/change.js';
import * as dashView from './views/dash.js';

const root = document.getElementById('app');
const tabbar = document.getElementById('tabbar');

const ctx = {
  store: null,
  derived: new Map(),
  flash: null,
  go(hash) { if (location.hash === hash) render(); else location.hash = hash; },
  toast(type, text) { this.flash = [type, text]; },
  takeFlash() { const f = this.flash; this.flash = null; return f; },
};

let current = null;   // az aktuális nézet modulja
let lastKey = '';     // az aktuális útvonal (újrarajzolás eldöntéséhez)

function route() {
  const [, name = 'home', arg = ''] = (location.hash || '#/home').split('/');
  if (name === 'day') return { view: dayView, tab: 'day', arg: isDate(arg) ? arg : todayStr() };
  if (name === 'settings') return { view: settingsView, tab: 'settings', arg: '' };
  if (name === 'change') return { view: changeView, tab: 'change', arg: '' };
  if (name === 'dash') return { view: dashView, tab: 'dash', arg: '' };
  if (name === 'week') return { view: weekView, tab: 'week', arg: mondayOf(isDate(arg) ? arg : todayStr()) };
  return { view: homeView, tab: 'home', arg: '' };
}

function render(fromData = false) {
  const s = ctx.store;
  if (!s || !s.authReady) { root.innerHTML = '<div class="boot">Betöltés…</div>'; return; }
  window.__hpBooted = true;

  if (!s.user) {
    tabbar.hidden = true;
    if (current !== loginView) { current = loginView; lastKey = 'login'; root.className = ''; root.innerHTML = loginView.html(ctx); loginView.mount(root, ctx); }
    return;
  }
  if (!s.loaded) { root.innerHTML = '<div class="boot">Adatok betöltése…</div>'; current = null; return; }

  const r = route();
  const key = `${r.tab}/${r.arg}`;
  // Adatváltozáskor a félig kitöltött űrlapot nem rajzoljuk újra
  if (fromData && key === lastKey && r.view.keepOnDataChange?.()) return;

  const sameRoute = key === lastKey;
  ctx.derived = deriveAll(s.days, s.prices, SETTINGS.defaultPrice, { changes: s.changes, readTime: SETTINGS.readTime, now: nowStr() });
  current = r.view;
  lastKey = key;
  tabbar.hidden = false;
  tabbar.querySelectorAll('a').forEach(a => a.classList.toggle('on', a.dataset.tab === r.tab));
  root.className = r.view.wide ? 'wide' : '';
  const y = fromData && sameRoute ? window.scrollY : 0;
  root.innerHTML = r.view.html(ctx, r.arg);
  r.view.mount?.(root, ctx, r.arg);
  window.scrollTo(0, y);
}

async function boot() {
  try {
    if (firebaseConfig.apiKey) {
      const { createFirebaseStore } = await import('./store-firebase.js');
      ctx.store = await createFirebaseStore(firebaseConfig);
    } else {
      const { createDemoStore } = await import('./store-demo.js');
      ctx.store = await createDemoStore();
    }
  } catch (e) {
    console.error(e);
    window.__hpBooted = true;
    root.innerHTML = `<div class="boot"><div class="msg err">Nem sikerült elindítani az alkalmazást (${String(e.message || e).replace(/</g, '&lt;')}). Ellenőrizd az internetkapcsolatot, majd töltsd újra.</div></div>`;
    return;
  }
  ctx.store.onChange(() => render(true));
  window.addEventListener('hashchange', () => render(false));
  render(false);
}

boot();
initUpdates(() => !!current?.isDirty?.());
justUpdated().then(info => {
  if (!info) return;
  ctx.toast('ok', `Frissítve: ${info.version}. ${info.notes.join(' · ')}`);
  if (current && !current.keepOnDataChange?.()) render(true);
});
