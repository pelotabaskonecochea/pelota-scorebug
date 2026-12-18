// Lógica pura de tanteo para pelota paleta. Sin dependencias, testeable con Node.
//
// El marcador de un partido se DERIVA de un registro de eventos (`log`):
//   'A' / 'B'  = un tanto para el equipo A / B
//   'a' / 'b'  = corrección: restar un tanto al equipo A / B en el set en curso
// Así "deshacer" es simplemente quitar el último caracter, y nunca se
// desincronizan sets, tie-break y ganador.

export const PRESETS = {
  sets12: { type: 'sets', setTo: 12, tbTo: 7, setsToWin: 2, winBy: 1, label: '2 sets a 12 (TB a 7)' },
  p25: { type: 'points', to: 25, winBy: 1, label: 'A 25' },
  p30: { type: 'points', to: 30, winBy: 1, label: 'A 30' },
  p35: { type: 'points', to: 35, winBy: 1, label: 'A 35' },
  p40: { type: 'points', to: 40, winBy: 1, label: 'A 40' },
};

export function normFormat(f) {
  f = f || {};
  if (f.type === 'points') {
    return { type: 'points', to: clampInt(f.to, 1, 999, 30), winBy: clampInt(f.winBy, 1, 5, 1) };
  }
  return {
    type: 'sets',
    setTo: clampInt(f.setTo, 1, 99, 12),
    tbTo: clampInt(f.tbTo, 0, 99, 7), // 0 = sin tie-break (el set decisivo se juega a setTo)
    setsToWin: clampInt(f.setsToWin, 1, 5, 2),
    winBy: clampInt(f.winBy, 1, 5, 1),
  };
}

export function formatLabel(f) {
  f = normFormat(f);
  if (f.type === 'points') return `A ${f.to}`;
  const n = f.setsToWin;
  let s = `${n === 1 ? '1 set' : n + ' sets'} a ${f.setTo}`;
  if (f.tbTo && n > 1) s += ` (TB a ${f.tbTo})`;
  if (f.winBy > 1) s += ` · dif. ${f.winBy}`;
  return s;
}

function clampInt(v, min, max, dflt) {
  const n = parseInt(v, 10);
  if (!Number.isFinite(n)) return dflt;
  return Math.min(max, Math.max(min, n));
}

function targetFor(f, setIndex, setsWonA, setsWonB) {
  if (f.type === 'points') return f.to;
  const deciding = setsWonA === f.setsToWin - 1 && setsWonB === f.setsToWin - 1 && f.setsToWin > 1;
  return deciding && f.tbTo ? f.tbTo : f.setTo;
}

function setOver(a, b, target, winBy) {
  return (a >= target || b >= target) && Math.abs(a - b) >= winBy;
}

/**
 * Calcula el estado completo de un partido.
 * @returns {{
 *   format, sets: {a:number,b:number,target:number,tb:boolean,winner:''|'A'|'B'}[],
 *   current: number, setsA:number, setsB:number, winner:''|'A'|'B', over:boolean,
 *   lastEvent: null|{type:'set'|'match', team:'A'|'B', index:number}
 * }}
 */
export function computeScore(format, log) {
  const f = normFormat(format);
  log = typeof log === 'string' ? log : '';
  const sets = [];
  let setsA = 0, setsB = 0, winner = '', lastEvent = null;
  const newSet = () => {
    const target = targetFor(f, sets.length, setsA, setsB);
    const tb = f.type === 'sets' && target !== f.setTo;
    sets.push({ a: 0, b: 0, target, tb, winner: '' });
  };
  newSet();

  for (const ch of log) {
    if (winner) break; // partido terminado: se ignora lo que sobre
    const s = sets[sets.length - 1];
    lastEvent = null;
    if (ch === 'A') s.a++;
    else if (ch === 'B') s.b++;
    else if (ch === 'a') { s.a = Math.max(0, s.a - 1); continue; }
    else if (ch === 'b') { s.b = Math.max(0, s.b - 1); continue; }
    else continue;

    if (setOver(s.a, s.b, s.target, f.winBy)) {
      s.winner = s.a > s.b ? 'A' : 'B';
      if (f.type === 'points') {
        winner = s.winner;
        lastEvent = { type: 'match', team: winner, index: 0 };
        break;
      }
      if (s.winner === 'A') setsA++; else setsB++;
      if (setsA >= f.setsToWin || setsB >= f.setsToWin) {
        winner = setsA > setsB ? 'A' : 'B';
        lastEvent = { type: 'match', team: winner, index: sets.length - 1 };
      } else {
        lastEvent = { type: 'set', team: s.winner, index: sets.length - 1 };
        newSet();
      }
    }
  }
  return {
    format: f, sets, current: sets.length - 1, setsA, setsB, winner, over: !!winner, lastEvent,
  };
}

/** Puntos totales a favor de cada equipo (para tabla de posiciones). */
export function totals(sc) {
  let a = 0, b = 0;
  for (const s of sc.sets) { a += s.a; b += s.b; }
  return { a, b };
}

/** Texto corto del resultado: "12-8 7-12 7-4" o "30-22". */
export function resultText(sc, { includeCurrent = true } = {}) {
  return sc.sets
    .filter((s, i) => includeCurrent || s.winner || i < sc.current)
    .filter((s) => s.a || s.b || s.winner)
    .map((s) => `${s.a}-${s.b}`)
    .join('  ');
}

/**
 * Genera un log equivalente a un resultado cargado a mano.
 * sets: [[a,b],[a,b],...] — los puntos del perdedor van primero para que el set
 * termine justo en el último tanto del ganador.
 */
export function logFromSets(format, sets) {
  let log = '';
  for (const [a0, b0] of sets) {
    const a = Math.max(0, parseInt(a0, 10) || 0);
    const b = Math.max(0, parseInt(b0, 10) || 0);
    if (a >= b) log += 'B'.repeat(b) + 'A'.repeat(a);
    else log += 'A'.repeat(a) + 'B'.repeat(b);
  }
  return log;
}

/**
 * Tabla de posiciones de un grupo.
 * matches: partidos (objetos) ya filtrados por torneo/grupo.
 * Orden: partidos ganados, diferencia de sets, diferencia de tantos, tantos a favor.
 */
export function standings(matches) {
  const rows = new Map();
  const row = (name) => {
    const key = (name || '').trim();
    if (!rows.has(key)) rows.set(key, { name: key, pj: 0, pg: 0, pp: 0, sf: 0, sc: 0, tf: 0, tc: 0 });
    return rows.get(key);
  };
  for (const m of matches) {
    const A = m.teamA?.name, B = m.teamB?.name;
    if (!A || !B) continue;
    const ra = row(A), rb = row(B);
    if (m.status !== 'finished') continue;
    const sc = computeScore(m.format, m.log);
    if (!sc.winner) continue;
    const t = totals(sc);
    const isSets = sc.format.type === 'sets';
    ra.pj++; rb.pj++;
    if (sc.winner === 'A') { ra.pg++; rb.pp++; } else { rb.pg++; ra.pp++; }
    if (isSets) { ra.sf += sc.setsA; ra.sc += sc.setsB; rb.sf += sc.setsB; rb.sc += sc.setsA; }
    ra.tf += t.a; ra.tc += t.b; rb.tf += t.b; rb.tc += t.a;
  }
  return [...rows.values()].sort((x, y) =>
    y.pg - x.pg ||
    (y.sf - y.sc) - (x.sf - x.sc) ||
    (y.tf - y.tc) - (x.tf - x.tc) ||
    y.tf - x.tf ||
    x.name.localeCompare(y.name, 'es'));
}

/** Orden natural de partidos dentro de un torneo. */
export function byOrder(a, b) {
  return (a.order ?? 0) - (b.order ?? 0) || String(a.when || '').localeCompare(String(b.when || '')) ||
    String(a.id).localeCompare(String(b.id));
}
