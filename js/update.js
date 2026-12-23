// Frissítéskezelés: új verzió keresése megnyitáskor, előtérbe hozáskor és óránként; telepítés egy koppintásra.
// A verziószám és a változások listája a sw.js elején van (egyetlen helyen).
import { esc } from './util.js';

let reg = null;
let requested = false; // a felhasználó kérte a frissítést → átvétel után újratöltünk
let isBusy = () => false;

const ask = worker => new Promise(ok => {
  if (!worker) return ok(null);
  const ch = new MessageChannel();
  const t = setTimeout(() => ok(null), 2000);
  ch.port1.onmessage = e => { clearTimeout(t); ok(e.data); };
  worker.postMessage({ type: 'INFO' }, [ch.port2]);
});

/** A futó verzió adatai: { version, notes } vagy null */
export const currentInfo = () => ask(navigator.serviceWorker?.controller);

async function showBar(worker) {
  const info = await ask(worker);
  if (reg?.waiting !== worker) return;
  document.getElementById('updbar')?.remove();
  const bar = document.createElement('div');
  bar.id = 'updbar';
  bar.setAttribute('role', 'status');
  bar.innerHTML = `<div><b>Új verzió érhető el${info ? ` (${esc(info.version)})` : ''}</b>${info?.notes?.length ? `<span>${esc(info.notes[0])}</span>` : ''}</div>
    <button class="primary" type="button">Frissítés</button>`;
  bar.querySelector('button').addEventListener('click', e => {
    if (isBusy() && !confirm('Az űrlapon nem mentett adatok vannak, ezek elvesznek. Mégis frissíted?')) return;
    requested = true;
    e.target.disabled = true;
    e.target.textContent = 'Frissítés…';
    (reg.waiting || worker).postMessage({ type: 'SKIP_WAITING' });
  });
  document.body.appendChild(bar);
}

/** Kézi keresés a Beállításokból. Eredmény: 'new' | 'latest' | 'offline' | 'none' */
export async function checkUpdate() {
  if (!reg) return 'none';
  try { await reg.update(); } catch { return 'offline'; }
  const w = reg.installing;
  if (w) await new Promise(ok => { const f = () => { if (w.state !== 'installing') ok(); }; w.addEventListener('statechange', f); f(); });
  if (reg.waiting) { showBar(reg.waiting); return 'new'; }
  return 'latest';
}

export async function initUpdates(busy) {
  if (!('serviceWorker' in navigator)) return;
  isBusy = busy;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (requested) location.reload(); });
  try { reg = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }); } catch { return; }
  const watch = w => w?.addEventListener('statechange', () => {
    if (w.state === 'installed' && navigator.serviceWorker.controller) showBar(w);
  });
  if (reg.waiting && navigator.serviceWorker.controller) showBar(reg.waiting);
  watch(reg.installing);
  reg.addEventListener('updatefound', () => watch(reg.installing));

  let last = Date.now();
  const check = () => { if (Date.now() - last > 60000) { last = Date.now(); reg.update().catch(() => {}); } };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
  setInterval(check, 3600000);
}

/** Frissítés utáni első indításkor visszaadja az új verzió adatait, egyébként null */
export async function justUpdated() {
  const info = await currentInfo();
  if (!info) return null;
  let prev = null;
  try { prev = localStorage.getItem('hp-version'); localStorage.setItem('hp-version', info.version); } catch { return null; }
  return prev && prev !== info.version ? info : null;
}
