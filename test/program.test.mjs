// Futtatás: node test/program.test.mjs – a napi program és a kézi váltások együttese
import assert from 'node:assert';
import { readFileSync, readdirSync } from 'node:fs';
import { thermoEvents, thermoBetween } from '../js/calc.js';
import { cleanChange, changeId } from '../js/state.js';
const P = [{ t: '20:00', v: 22 }, { t: '08:00', v: 24 }];
const map = list => new Map(list.map(c => { const b = cleanChange(c); return [changeId(b), b]; }));
const day = (m, d, n) => thermoBetween(thermoEvents(m, '2027-01-10'), `${d}T00:00`, `${n}T00:00`)?.segs.map(s => `${s.from}-${s.to}:${s.v}`).join(' ');
const base = [{ at: '2026-12-20T20:00', type: 'termosztat', value: 22 }, { at: '2026-12-21T00:00', type: 'program', value: P }];
assert.equal(day(map(base), '2026-12-22', '2026-12-23'), '00:00-08:00:22 08:00-20:00:24 20:00-24:00:22');
// kézi eltérés: a következő programváltásig él
assert.equal(day(map([...base, { at: '2026-12-23T10:00', type: 'termosztat', value: 30 }]), '2026-12-23', '2026-12-24'),
  '00:00-08:00:22 08:00-10:00:24 10:00-20:00:30 20:00-24:00:22');
// azonos időpontban a kézi nyer
assert.equal(day(map([...base, { at: '2026-12-23T08:00', type: 'termosztat', value: 26 }]), '2026-12-23', '2026-12-24'),
  '00:00-08:00:22 08:00-20:00:26 20:00-24:00:22');
// új program leváltja a régit
assert.equal(day(map([...base, { at: '2026-12-25T00:00', type: 'program', value: [{ t: '06:00', v: 23 }] }]), '2026-12-26', '2026-12-27'), '00:00-24:00:23');
// leállítás: az utolsó érték marad
assert.equal(day(map([...base, { at: '2026-12-23T12:00', type: 'program', value: [] }]), '2026-12-23', '2026-12-24'), '00:00-08:00:22 08:00-24:00:24');
// a sw.js minden js fájlt eltárol
const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
for (const [dir, pre] of [['../js/', 'js/'], ['../js/views/', 'js/views/']])
  for (const f of readdirSync(new URL(dir, import.meta.url)).filter(f => f.endsWith('.js'))) assert(sw.includes(`'${pre}${f}'`), `Hiányzik a sw.js listájából: ${pre}${f}`);
console.log('program teszt rendben');
