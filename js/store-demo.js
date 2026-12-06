// Demó-adatréteg: ugyanaz a felület, mint a Firebase-esé, de az adatok a böngésző localStorage-ében vannak.
// Akkor fut, ha a config.js-ben még nincs kitöltve a Firebase-beállítás.
import { createState, cleanDay, planImport, cleanChange, changeId } from './state.js';
import { SEED_DAYS, SEED_WEEKS, SEED_PRICES } from './seed.js';

const KEY = 'hoszivattyu-demo-v1';

export async function createDemoStore() {
  const s = createState();
  s.demo = true;

  let data;
  try { data = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { data = null; }
  if (!data) {
    data = {
      days: Object.fromEntries(SEED_DAYS.map(({ date, ...rest }) => [date, rest])),
      weeks: Object.fromEntries(SEED_WEEKS.map(({ id, program }) => [id, { program }])),
      prices: SEED_PRICES,
    };
  }
  const sync = () => {
    s.days = new Map(Object.entries(data.days));
    s.weeks = new Map(Object.entries(data.weeks));
    s.prices = [...data.prices].sort((a, b) => a.validFrom.localeCompare(b.validFrom));
    s.changes = new Map(Object.entries(data.changes || {}));
    try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* privát mód */ }
    s.emit();
  };

  s.user = { uid: 'demo', email: 'demó mód' };
  s.authReady = true;
  s.loaded = true;

  Object.assign(s, {
    signIn: async () => {},
    signOut: async () => { localStorage.removeItem(KEY); location.reload(); },
    saveDay: (date, d) => { data.days[date] = cleanDay(d); sync(); },
    patchDay: (date, d) => { data.days[date] = { ...(data.days[date] || {}), ...d, updatedAt: Date.now() }; sync(); },
    deleteDay: date => { delete data.days[date]; sync(); },
    saveWeek: (id, program) => { if (program) data.weeks[id] = { program }; else delete data.weeks[id]; sync(); },
    savePrice: (validFrom, price) => { data.prices = data.prices.filter(p => p.validFrom !== validFrom).concat({ validFrom, price }); sync(); },
    deletePrice: validFrom => { data.prices = data.prices.filter(p => p.validFrom !== validFrom); sync(); },
    saveChange: c => { const body = cleanChange(c); (data.changes ||= {})[changeId(body)] = body; sync(); },
    deleteChange: id => { delete (data.changes || {})[id]; sync(); },
    importData: (imp, overwrite) => {
      const ops = planImport(s, imp, overwrite);
      for (const [col, id, body] of ops.list) {
        if (col === 'days') data.days[id] = body;
        else if (col === 'weeks') data.weeks[id] = { program: body.program };
        else if (col === 'changes') (data.changes ||= {})[id] = body;
        else data.prices = data.prices.filter(p => p.validFrom !== id).concat({ validFrom: id, price: body.price });
      }
      sync();
      return ops.count;
    },
  });
  sync();
  return s;
}
