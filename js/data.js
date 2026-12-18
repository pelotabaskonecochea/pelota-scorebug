// Estado compartido (live + partidos + torneos) y acciones comunes de tablet y panel.
import { computeScore, byOrder, normFormat } from './scoring.js?v=__V__';

export const DEFAULT_LIVE = {
  matchId: '',
  tid: '',
  scene: 'none', // 'scorebug' | 'break' | 'none'
  brk: { title: '', cur: true, next: true, nextN: 3, prev: true, prevN: 3, table: true },
  timeout: null, // { team: 'A'|'B', until: ms }
  ui: { scale: 1, opacity: 0.62, header: true, players: true, footer: false, logo: true },
};

export function mergeLive(l) {
  l = l || {};
  return {
    ...DEFAULT_LIVE, ...l,
    brk: { ...DEFAULT_LIVE.brk, ...(l.brk || {}) },
    ui: { ...DEFAULT_LIVE.ui, ...(l.ui || {}) },
  };
}

/** Suscribe a las 3 ramas y entrega un estado combinado cada vez que algo cambia. */
export function watchAll(store, cb) {
  const st = { live: mergeLive(null), matches: {}, tournaments: {}, ready: 0 };
  const fire = () => { if (st.ready >= 3) cb(view(st)); };
  const offs = [
    store.watch('live', (v) => { st.live = mergeLive(v); mark('l'); }),
    store.watch('matches', (v) => { st.matches = v || {}; mark('m'); }),
    store.watch('tournaments', (v) => { st.tournaments = v || {}; mark('t'); }),
  ];
  const seen = new Set();
  function mark(k) { if (!seen.has(k)) { seen.add(k); st.ready = seen.size; } fire(); }
  return () => offs.forEach((o) => o && o());
}

function view(st) {
  const matches = Object.entries(st.matches).map(([id, m]) => ({ id, ...m, format: normFormat(m.format) }));
  matches.sort(byOrder);
  const live = st.live;
  const current = matches.find((m) => m.id === live.matchId) || null;
  const tid = current?.tid || live.tid || '';
  const tournament = tid ? { id: tid, ...(st.tournaments[tid] || {}) } : null;
  const inT = matches.filter((m) => (m.tid || '') === tid);
  return {
    live, matches, tournaments: st.tournaments, current, tournament, tid,
    score: current ? computeScore(current.format, current.log) : null,
    upcoming: inT.filter((m) => m.status !== 'finished' && m.id !== live.matchId),
    played: inT.filter((m) => m.status === 'finished')
      .sort((a, b) => (b.finishedAt || 0) - (a.finishedAt || 0)),
    inTournament: inT,
  };
}

// ───────────── Acciones ─────────────
export async function addEvent(store, mid, ch) {
  let result = null;
  await store.transact('matches/' + mid, (m) => {
    if (!m) return m; // aún no cargado: Firebase reintenta con el valor real
    const log = typeof m.log === 'string' ? m.log : '';
    const before = computeScore(m.format, log);
    if (before.over && (ch === 'A' || ch === 'B')) { result = before; return; } // abortar
    m.log = log + ch;
    if (m.status === 'scheduled' || !m.status) m.status = 'live';
    m.updatedAt = store.now();
    result = computeScore(m.format, m.log);
    return m;
  });
  return result;
}

export async function undo(store, mid) {
  await store.transact('matches/' + mid, (m) => {
    if (!m) return m;
    const log = typeof m.log === 'string' ? m.log : '';
    if (!log.length) return;
    m.log = log.slice(0, -1);
    if (m.status === 'finished') m.status = 'live';
    m.updatedAt = store.now();
    return m;
  });
}

export async function startMatch(store, m) {
  const up = {
    ['matches/' + m.id + '/status']: m.status === 'finished' ? 'finished' : 'live',
    ['matches/' + m.id + '/updatedAt']: store.now(),
    'live/matchId': m.id,
    'live/tid': m.tid || '',
    'live/scene': 'scorebug',
    'live/timeout': null,
  };
  await store.update('', up);
}

export async function finishMatch(store, m, { showBreak = true } = {}) {
  const up = {
    ['matches/' + m.id + '/status']: 'finished',
    ['matches/' + m.id + '/finishedAt']: store.now(),
    'live/timeout': null,
  };
  if (showBreak) up['live/scene'] = 'break';
  await store.update('', up);
}

export async function setScene(store, scene) {
  await store.update('live', { scene, timeout: null });
}

export async function callTimeout(store, team, secs = 60) {
  await store.set('live/timeout', { team, until: store.now() + secs * 1000 });
}

export async function cancelTimeout(store) {
  await store.set('live/timeout', null);
}

export function nextScheduled(v) {
  return v.upcoming.find((m) => m.status === 'scheduled' || !m.status) || null;
}
