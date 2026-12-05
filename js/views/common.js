// A nézetek közös darabjai: értesítések, szinkron-állapot.
import { esc } from '../util.js';

export function banners(ctx) {
  const s = ctx.store;
  let out = '';
  const f = ctx.takeFlash();
  if (f) out += `<div class="msg ${f[0]}">${esc(f[1])}</div>`;
  if (s.error) out += `<div class="msg err">${esc(s.error)}</div>`;
  if (s.demo) out += `<div class="msg warn">Demó mód: az adatok csak ebben a böngészőben vannak. A config.js kitöltése után a Firebase-be kerülnek.</div>`;
  return out;
}

export function syncStatus(ctx) {
  const s = ctx.store;
  if (s.demo) return '';
  if (s.pending) return `<div class="status">☁︎ Feltöltés folyamatban… (offline is mentve)</div>`;
  if (s.offline) return `<div class="status">Offline – a módosítások hálózatra kerüléskor szinkronizálódnak</div>`;
  return '';
}
