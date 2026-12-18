// Capa de datos: Firebase Realtime Database (producción) o modo demo local.
// Ambas implementaciones exponen la misma API basada en rutas:
//   watch(path, cb) → unsubscribe     set(path, value)     update(path, {sub/path: value})
//   push(path, value) → id            remove(path)         transact(path, fn)
//   onAuth(cb)  signIn(email, pass)  signOut()  now()  (hora del servidor en ms)
import { firebaseConfig } from './config.js?v=__V__';

const FB = 'https://www.gstatic.com/firebasejs/13.5.1/';

const params = new URLSearchParams(location.search);
export const DEMO = params.has('demo') || !firebaseConfig.apiKey;

let impl;
export async function getStore() {
  if (!impl) impl = DEMO ? createDemoStore() : await createFirebaseStore();
  return impl;
}

// ───────────────────────── Firebase ─────────────────────────
async function createFirebaseStore() {
  const [{ initializeApp }, dbm, authm] = await Promise.all([
    import(FB + 'firebase-app.js'),
    import(FB + 'firebase-database.js'),
    import(FB + 'firebase-auth.js'),
  ]);
  const app = initializeApp(firebaseConfig);
  const db = dbm.getDatabase(app);
  const auth = authm.getAuth(app);
  await authm.setPersistence(auth, authm.browserLocalPersistence).catch(() => {});

  // Firebase no acepta '' como ruta: la raíz se pide sin ruta.
  const R = (path) => (path ? dbm.ref(db, path) : dbm.ref(db));

  let offset = 0;
  dbm.onValue(dbm.ref(db, '.info/serverTimeOffset'), (s) => { offset = s.val() || 0; });
  const connListeners = new Set();
  let connected = false;
  dbm.onValue(dbm.ref(db, '.info/connected'), (s) => {
    connected = !!s.val();
    connListeners.forEach((cb) => cb(connected));
  });

  return {
    demo: false,
    watch(path, cb) {
      return dbm.onValue(R(path), (s) => cb(s.val()), (err) => {
        console.warn('watch error', path, err);
        cb(null, err);
      });
    },
    set: (path, v) => dbm.set(R(path), v),
    update: (path, obj) => dbm.update(R(path), obj),
    push: async (path, v) => (await dbm.push(R(path), v)).key,
    newId: (path) => dbm.push(R(path)).key,
    remove: (path) => dbm.remove(R(path)),
    transact: (path, fn) => dbm.runTransaction(R(path), fn),
    now: () => Date.now() + offset,
    onConnection(cb) { connListeners.add(cb); cb(connected); return () => connListeners.delete(cb); },
    onAuth(cb) {
      return authm.onAuthStateChanged(auth, async (user) => {
        if (!user) return cb(null);
        // Es operador si figura en /admins/{uid} (lo verifican también las reglas)
        let admin = false;
        try {
          const s = await dbm.get(dbm.ref(db, 'admins/' + user.uid));
          admin = s.val() === true;
        } catch (e) { admin = false; }
        cb({ uid: user.uid, email: user.email, admin });
      });
    },
    signIn: (email, pass) => authm.signInWithEmailAndPassword(auth, email, pass),
    signOut: () => authm.signOut(auth),
  };
}

// ───────────────────────── Demo local ─────────────────────────
// Guarda todo en localStorage y sincroniza pestañas del mismo navegador.
function createDemoStore() {
  const KEY = 'pelota-demo-db-v2';
  let data = {};
  try { data = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { data = {}; }
  const listeners = new Set(); // {path, cb, last}
  const bc = 'BroadcastChannel' in window ? new BroadcastChannel(KEY) : null;

  const split = (p) => String(p || '').split('/').filter(Boolean);
  const get = (p) => split(p).reduce((o, k) => (o == null ? undefined : o[k]), data) ?? null;
  const clean = (v) => (v === undefined ? null : JSON.parse(JSON.stringify(v)));
  function put(p, v) {
    const ks = split(p);
    if (!ks.length) { data = v ?? {}; return; }
    let o = data;
    for (const k of ks.slice(0, -1)) { if (typeof o[k] !== 'object' || o[k] === null) o[k] = {}; o = o[k]; }
    const last = ks[ks.length - 1];
    if (v === null || v === undefined) delete o[last]; else o[last] = clean(v);
  }
  function emit() {
    for (const l of listeners) {
      const v = get(l.path);
      const s = JSON.stringify(v);
      if (s !== l.last) { l.last = s; l.cb(clean(v)); }
    }
  }
  function commit() {
    try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { console.warn(e); }
    bc?.postMessage('changed');
    emit();
  }
  function reload() {
    try { data = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { /* ignore */ }
    emit();
  }
  bc && (bc.onmessage = reload);
  window.addEventListener('storage', (e) => { if (e.key === KEY) reload(); });

  let seq = 0;
  const newId = () => 'd' + Date.now().toString(36) + (seq++).toString(36) + Math.random().toString(36).slice(2, 6);

  return {
    demo: true,
    watch(path, cb) {
      const l = { path, cb, last: undefined };
      listeners.add(l);
      queueMicrotask(() => { l.last = JSON.stringify(get(path)); cb(clean(get(path))); });
      return () => listeners.delete(l);
    },
    async set(path, v) { put(path, v); commit(); },
    async update(path, obj) {
      for (const [k, v] of Object.entries(obj)) put(split(path).concat(split(k)).join('/'), v);
      commit();
    },
    async push(path, v) { const id = newId(); put(path + '/' + id, v); commit(); return id; },
    newId,
    async remove(path) { put(path, null); commit(); },
    async transact(path, fn) { const v = fn(clean(get(path))); if (v !== undefined) { put(path, v); commit(); } },
    now: () => Date.now(),
    onConnection(cb) { cb(true); return () => {}; },
    onAuth(cb) {
      const u = sessionStorage.getItem('demo-user');
      queueMicrotask(() => cb(u ? { uid: 'demo', email: u, admin: true } : null));
      this._authCb = cb;
      return () => {};
    },
    async signIn(email) { sessionStorage.setItem('demo-user', email || 'demo'); this._authCb?.({ uid: 'demo', email, admin: true }); },
    async signOut() { sessionStorage.removeItem('demo-user'); this._authCb?.(null); },
  };
}

// ───────────────────────── Auto-actualización ─────────────────────────
// Cada página lleva la versión con la que fue publicada (__V__ lo reemplaza el
// workflow de GitHub Actions por el commit). Si version.json cambia, la página se
// recarga sola con la nueva versión — clave para el overlay de PRISM/OBS, que
// nadie refresca a mano durante una transmisión.
export const VERSION = '__V__';
export function autoUpdate({ everyMs = 60000, canReload = () => true } = {}) {
  if (VERSION.startsWith('__')) return; // desarrollo local
  const check = async () => {
    try {
      const r = await fetch('version.json?t=' + Date.now(), { cache: 'no-store' });
      const { v } = await r.json();
      if (v && v !== VERSION && canReload()) {
        const p = new URLSearchParams(location.search);
        p.set('_v', v); // URL nueva: evita que la CDN devuelva el HTML viejo
        location.replace(location.pathname + '?' + p.toString() + location.hash);
      }
    } catch (e) { /* sin conexión: se reintenta */ }
  };
  setInterval(check, everyMs);
  setTimeout(check, 5000);
}
