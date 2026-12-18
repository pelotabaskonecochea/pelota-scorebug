// Control del partido desde tablet: botones enormes, deshacer, minutos y escenas.
import { getStore, autoUpdate } from './store.js?v=__V__';
import { watchAll, addEvent, undo, startMatch, finishMatch, setScene, callTimeout, cancelTimeout, nextScheduled } from './data.js?v=__V__';
import { computeScore, formatLabel } from './scoring.js?v=__V__';
import { el, clear, $, teamName, fmtClock, toast, loginGate, connBadge } from './ui.js?v=__V__';

const store = await getStore();
await loginGate(store, $('#gate'), { title: 'Tablet · Tanteador' });

const app = $('#app');
let V = null;
let swapped = localStorage.getItem('tablet-swap') === '1';
let picking = false;
let busy = false;

// ───── Estructura fija (se construye una vez; luego solo se actualiza) ─────
const conn = el('span.conn');
const title = el('div.t-title');
const sceneBtns = {
  scorebug: el('button.btn.sm', { text: 'Tanteador', onclick: () => setScene(store, 'scorebug') }),
  break: el('button.btn.sm', { text: 'Intervalo', onclick: () => setScene(store, 'break') }),
  none: el('button.btn.sm', { text: 'Ocultar', onclick: () => setScene(store, 'none') }),
};
const menuBtn = el('button.btn.sm.ghost', { text: '☰', 'aria-label': 'Menú', onclick: () => menu.showModal() });
const topbar = el('header.t-top', conn, title, el('div.scenes', Object.values(sceneBtns)), menuBtn);

const toBanner = el('div.t-timeout.hidden');

function half(side) {
  const name = el('div.h-name');
  const players = el('div.h-players');
  const big = el('div.h-big', { text: '0' });
  const sets = el('div.h-sets');
  const pad = el('button.h-pad', { 'aria-label': 'Tanto', onclick: () => point(side) },
    el('div.h-head', name, players), big, sets, el('div.h-hint', { text: '+1 tanto' }));
  const minus = el('button.btn.h-minus', { class: 's' + side, text: '−1', onclick: () => event(side.toLowerCase()) });
  const tout = el('button.btn.h-tout', { class: 's' + side, text: 'Minuto', onclick: () => timeout(side) });
  return { side, name, players, big, sets, pad, minus, tout };
}
const H = { A: half('A'), B: half('B') };
const undoBtn = el('button.btn.t-undo', { text: '↶ Deshacer', onclick: doUndo });
const courts = el('main.t-court');
const bottom = el('footer.t-bottom');
const overlay = el('div.t-over.hidden'); // partido terminado / sin partido
const picker = el('div.t-picker.hidden');

const menu = el('dialog',
  el('h2', { text: 'Opciones' }),
  el('div.stack',
    el('button.btn', { text: '⇄ Invertir lados (izquierda / derecha)', onclick: () => { swapped = !swapped; localStorage.setItem('tablet-swap', swapped ? '1' : '0'); layout(); render(); menu.close(); } }),
    el('button.btn', { text: 'Elegir otro partido', onclick: () => { picking = true; menu.close(); render(); } }),
    el('button.btn', { text: 'Marcar partido como finalizado', onclick: async () => { menu.close(); if (V?.current && confirm('¿Finalizar el partido actual?')) await finishMatch(store, V.current); } }),
    el('label', 'Duración del minuto (segundos)',
      el('input', { id: 'tout-secs', type: 'number', min: 10, max: 600, value: localStorage.getItem('tout-secs') || 60,
        onchange: (e) => localStorage.setItem('tout-secs', e.target.value) })),
    el('a.btn.ghost', { href: 'control.html' + location.search, text: 'Abrir panel completo' }),
    el('button.btn.danger', { text: 'Cerrar sesión', onclick: () => store.signOut().then(() => location.reload()) })),
  el('div.dlg-actions', el('button.btn', { text: 'Cerrar', onclick: () => menu.close() })));

clear(app, topbar, toBanner, courts, bottom, overlay, picker, menu);
connBadge(store, conn);
layout();

function layout() {
  const [L, R] = swapped ? [H.B, H.A] : [H.A, H.B];
  clear(courts, el('section.half', { class: 'side-' + L.side }, L.pad), el('section.half', { class: 'side-' + R.side }, R.pad));
  clear(bottom, L.minus, L.tout, undoBtn, R.tout, R.minus);
}

// Mantener la pantalla encendida
async function keepAwake() {
  try { if ('wakeLock' in navigator && document.visibilityState === 'visible') await navigator.wakeLock.request('screen'); } catch (e) { /* no soportado */ }
}
document.addEventListener('visibilitychange', keepAwake);
keepAwake();

watchAll(store, (v) => { V = v; render(); });
setInterval(tickTimeout, 250);
autoUpdate({ canReload: () => !busy });

// ───── Acciones ─────
const lastTap = { A: 0, B: 0 };
async function point(side) {
  const now = Date.now();
  if (now - lastTap[side] < 280) return; // evita doble toque accidental
  lastTap[side] = now;
  await event(side);
}

async function event(ch) {
  const m = V?.current;
  if (!m) return;
  busy = true;
  try {
    navigator.vibrate?.(25);
    const r = await addEvent(store, m.id, ch);
    if (r?.lastEvent?.type === 'set' && (ch === 'A' || ch === 'B')) {
      const t = r.lastEvent.team === 'A' ? m.teamA : m.teamB;
      toast(`Set para ${teamName(t, 'Equipo ' + (r.lastEvent.team === 'A' ? 1 : 2))} · Sets ${r.setsA}-${r.setsB}`, 3000);
    }
  } catch (e) { console.error(e); toast('No se pudo guardar. Revisá la conexión.'); }
  finally { busy = false; }
}

async function doUndo() {
  if (!V?.current) return;
  navigator.vibrate?.(15);
  await undo(store, V.current.id).catch((e) => { console.error(e); toast('No se pudo deshacer.'); });
}

async function timeout(side) {
  if (!V?.current) return;
  const t = V.live.timeout;
  if (t && t.team === side && store.now() < t.until) return cancelTimeout(store);
  const secs = parseInt(localStorage.getItem('tout-secs') || '60', 10) || 60;
  await callTimeout(store, side, secs);
}

// ───── Render ─────
function render() {
  if (!V) return;
  const m = V.current;
  for (const [k, b] of Object.entries(sceneBtns)) b.classList.toggle('on', V.live.scene === k);

  const showPicker = picking || !m;
  picker.classList.toggle('hidden', !showPicker);
  if (showPicker) renderPicker();
  if (!m) { title.textContent = 'Sin partido en curso'; overlay.classList.add('hidden'); return; }

  const sc = computeScore(m.format, m.log);
  const t = V.tournament;
  title.textContent = [t?.name, m.round || (m.group ? 'Grupo ' + m.group : ''), formatLabel(m.format)].filter(Boolean).join(' · ');

  for (const side of ['A', 'B']) {
    const h = H[side];
    const team = side === 'A' ? m.teamA : m.teamB;
    const cur = sc.sets[sc.current];
    h.name.textContent = teamName(team, side === 'A' ? 'Equipo 1' : 'Equipo 2');
    h.players.textContent = team?.players || '';
    h.big.textContent = String(side === 'A' ? cur.a : cur.b);
    clear(h.sets, sc.format.type === 'sets' ? sc.sets.map((s, i) => el('span.chip', {
      class: (i === sc.current && !sc.over ? 'cur ' : '') + (s.winner === side ? 'won' : ''),
      text: `${s.tb ? 'TB' : 'S' + (i + 1)} ${side === 'A' ? s.a : s.b}`,
    })) : el('span.chip.cur', { text: `a ${sc.format.to}` }));
    h.pad.disabled = sc.over;
    h.pad.parentElement?.classList.toggle('winner', sc.winner === side);
  }
  undoBtn.disabled = !(m.log || '').length;

  // Partido terminado
  if (sc.over || m.status === 'finished') {
    const w = sc.winner === 'A' ? m.teamA : m.teamB;
    const next = nextScheduled(V);
    clear(overlay, el('div.box',
      el('div.big', { text: sc.winner ? `Ganó ${teamName(w, 'Equipo ' + (sc.winner === 'A' ? 1 : 2))}` : 'Partido finalizado' }),
      el('div.res', { text: sc.sets.filter((s) => s.a || s.b).map((s) => `${s.a}-${s.b}`).join('   ') }),
      el('div.acts',
        m.status !== 'finished'
          ? el('button.btn.ok.xl', { text: 'Finalizar partido y mostrar intervalo', onclick: () => finishMatch(store, m) })
          : next ? el('button.btn.primary.xl', {
            text: `Empezar próximo: ${teamName(next.teamA, '?')} vs ${teamName(next.teamB, '?')}`,
            onclick: () => startMatch(store, next),
          }) : el('div.muted', { text: 'No hay más partidos programados.' }),
        m.status === 'finished' ? el('button.btn.xl', { text: 'Elegir otro partido', onclick: () => { picking = true; render(); } }) : null,
        el('button.btn.ghost.xl', { text: '↶ Deshacer último tanto', onclick: doUndo }))));
    overlay.classList.remove('hidden');
  } else overlay.classList.add('hidden');
  tickTimeout();
}

function tickTimeout() {
  if (!V) return;
  const t = V.live.timeout;
  const active = t && store.now() < t.until;
  toBanner.classList.toggle('hidden', !active);
  for (const s of ['A', 'B']) H[s].tout.classList.toggle('on', !!(active && t.team === s));
  if (!active) return;
  const team = t.team === 'A' ? V.current?.teamA : V.current?.teamB;
  if (!toBanner.firstChild) {
    toBanner.append(el('span.lbl'), el('span.clk'), el('button.btn.sm', { text: 'Terminar minuto', onclick: () => cancelTimeout(store) }));
  }
  toBanner.querySelector('.lbl').textContent = 'Minuto · ' + teamName(team, t.team);
  toBanner.querySelector('.clk').textContent = fmtClock(t.until - store.now());
}

function renderPicker() {
  const list = V.matches.filter((m) => m.status !== 'finished');
  const done = V.matches.filter((m) => m.status === 'finished').slice(-5).reverse();
  const tn = (m) => V.tournaments[m.tid]?.name || '';
  const item = (m) => el('button.pick', {
    onclick: async () => { picking = false; await startMatch(store, m); },
  },
  el('div.pm', { text: [tn(m), m.round, m.group ? 'Grupo ' + m.group : '', m.when].filter(Boolean).join(' · ') }),
  el('div.pt', { text: `${teamName(m.teamA, 'Equipo 1')}  vs  ${teamName(m.teamB, 'Equipo 2')}` }),
  el('div.pm', { text: formatLabel(m.format) + (m.status === 'live' ? ' · EN JUEGO' : '') }));
  clear(picker, el('div.box',
    el('div.row', el('h2', { text: 'Elegí el partido a llevar' }), el('div.spacer'),
      V.current ? el('button.btn', { text: 'Volver', onclick: () => { picking = false; render(); } }) : null),
    list.length ? el('div.picks', list.map(item))
      : el('p.muted', { text: 'No hay partidos cargados. Crealos desde el panel de control.' }),
    done.length ? [el('h3', { text: 'Finalizados (para corregir)' }), el('div.picks', done.map(item))] : null,
    el('a.btn.primary', { href: 'control.html' + location.search, text: 'Abrir panel de control' })));
}
