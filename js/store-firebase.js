// Firebase-adatréteg: e-mail + jelszavas belépés, Firestore helyi (offline) gyorsítótárral és élő szinkronnal.
// Az írások azonnal megjelennek a felületen; ha nincs hálózat, a Firestore később automatikusan feltölti őket.
import { FIREBASE_VERSION } from './config.js';
import { createState, cleanDay, planImport, cleanChange, changeId } from './state.js';

const CDN = `https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}`;

export async function createFirebaseStore(cfg) {
  const [{ initializeApp }, A, F] = await Promise.all([
    import(`${CDN}/firebase-app.js`),
    import(`${CDN}/firebase-auth.js`),
    import(`${CDN}/firebase-firestore.js`),
  ]);

  const app = initializeApp(cfg);
  const auth = A.getAuth(app);
  const db = F.initializeFirestore(app, {
    localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }),
  });

  const s = createState();
  let unsubs = [];
  const stop = () => { unsubs.forEach(u => u()); unsubs = []; };
  const loadedParts = new Set();
  const partLoaded = name => { loadedParts.add(name); if (loadedParts.size === 4) s.loaded = true; };

  A.onAuthStateChanged(auth, user => {
    stop();
    loadedParts.clear();
    s.user = user ? { uid: user.uid, email: user.email } : null;
    s.authReady = true;
    s.loaded = false;
    s.error = null;
    s.days = new Map(); s.weeks = new Map(); s.prices = []; s.changes = new Map();

    if (user) {
      unsubs.push(F.onSnapshot(F.collection(db, 'days'), { includeMetadataChanges: true }, snap => {
        s.days = new Map(snap.docs.map(d => [d.id, d.data()]));
        s.pending = snap.metadata.hasPendingWrites;
        s.offline = snap.metadata.fromCache;
        partLoaded('days');
        s.emit();
      }, e => s.fail(e)));

      unsubs.push(F.onSnapshot(F.collection(db, 'weeks'), snap => {
        s.weeks = new Map(snap.docs.map(d => [d.id, d.data()]));
        partLoaded('weeks');
        s.emit();
      }, e => s.fail(e)));

      unsubs.push(F.onSnapshot(F.collection(db, 'prices'), snap => {
        s.prices = snap.docs.map(d => ({ validFrom: d.id, price: Number(d.data().price) }))
          .sort((a, b) => a.validFrom.localeCompare(b.validFrom));
        partLoaded('prices');
        s.emit();
      }, e => s.fail(e)));

      unsubs.push(F.onSnapshot(F.collection(db, 'changes'), snap => {
        s.changes = new Map(snap.docs.map(d => [d.id, d.data()]));
        partLoaded('changes');
        s.emit();
      }, e => s.fail(e)));
    }
    s.emit();
  });

  // Az írásokat nem várjuk meg: a helyi gyorsítótár azonnal frissül, a feltöltés a háttérben megy.
  const write = p => { p.catch(e => s.fail(e)); };

  Object.assign(s, {
    signIn: (email, pw) => A.signInWithEmailAndPassword(auth, email, pw),
    signOut: () => A.signOut(auth),
    saveDay: (date, data) => write(F.setDoc(F.doc(db, 'days', date), cleanDay(data))),
    patchDay: (date, data) => write(F.setDoc(F.doc(db, 'days', date), { ...data, updatedAt: Date.now() }, { merge: true })),
    deleteDay: date => write(F.deleteDoc(F.doc(db, 'days', date))),
    saveWeek: (id, program) => write(program
      ? F.setDoc(F.doc(db, 'weeks', id), { program, updatedAt: Date.now() })
      : F.deleteDoc(F.doc(db, 'weeks', id))),
    savePrice: (validFrom, price) => write(F.setDoc(F.doc(db, 'prices', validFrom), { price })),
    deletePrice: validFrom => write(F.deleteDoc(F.doc(db, 'prices', validFrom))),
    saveChange: c => { const body = cleanChange(c); write(F.setDoc(F.doc(db, 'changes', changeId(body)), body)); },
    deleteChange: id => write(F.deleteDoc(F.doc(db, 'changes', id))),
    importData: (data, overwrite) => {
      const ops = planImport(s, data, overwrite);
      for (let i = 0; i < ops.list.length; i += 400) {   // egy köteg legfeljebb 500 írás lehet
        const batch = F.writeBatch(db);
        ops.list.slice(i, i + 400).forEach(([col, id, body]) => batch.set(F.doc(db, col, id), body));
        write(batch.commit());
      }
      return ops.count;
    },
  });
  return s;
}
