// Overlay para PRISM / OBS (fuente de navegador 1920×1080, fondo transparente).
// Solo LEE datos: no necesita usuario ni contraseña.
import { getStore, autoUpdate } from './store.js?v=__V__';
import { watchAll } from './data.js?v=__V__';
import { computeScore, standings } from './scoring.js?v=__V__';
import { el, clear, $, teamName, fmtClock, safeUrl } from './ui.js?v=__V__';
import { DEFAULT_LOGO } from './config.js?v=__V__';

const params = new URLSearchParams(location.search);
const stage = $('#stage');
const bug = $('#bug');
const brk = $('#brk');
if (params.has('bg')) document.body.classList.add('with-bg'); // vista previa con foto de cancha

// Escala el lienzo 1920×1080 al tamaño real de la ventana
function fit() {
  const s = Math.min(innerWidth / 1920, innerHeight / 1080) || 1;
  stage.style.transform = `scale(${s})`;
}
addEventListener('resize', fit);
fit();

let V = null;
let store;
let lastBugKey = '';
let lastBrkKey = '';
const prevCells = new Map();

(async () => {
  store = await getStore();
  watchAll(store, (v) => { V = v; render(); });
  setInterval(tick, 250);
  autoUpdate();
})();

function timeoutActive() {
  const t = V?.live.timeout;
  return !!(t && t.until && store.now() < t.until);
}

function tick() {
  if (!V) return;
  const clock = $('#brk-clock');
  if (clock && V.live.timeout) clock.textContent = fmtClock(V.live.timeout.until - store.now());
  // Al terminar el minuto, volver solo a la escena anterior
  const active = timeoutActive();
  if (active !== tick.wasActive) { tick.wasActive = active; render(); }
}

function render() {
  if (!V) return;
  const { live } = V;
  const to = timeoutActive();
  document.documentElement.style.setProperty('--a', String(clampNum(live.ui.opacity, 0.15, 1, 0.62)));
  bug.style.transform = `scale(${clampNum(live.ui.scale, 0.4, 2, 1)})`;

  const showBreak = live.scene === 'break' || to;
  const showBug = live.scene === 'scorebug' && !to && !!V.current;
  bug.classList.toggle('on', showBug);
  brk.classList.toggle('on', showBreak);
  if (showBug || V.current) renderBug();
  if (showBreak) renderBreak(to);
}

function clampNum(v, min, max, d) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d;
}

// ───────────── Tanteador (arriba a la derecha) ─────────────
function renderBug() {
  const m = V.current;
  if (!m) return;
  const sc = V.score;
  const ui = V.live.ui;
  const t = V.tournament || {};
  const key = JSON.stringify([m, ui, t.name, t.subtitle, t.logo, t.venue, t.date]);
  if (key === lastBugKey) return;
  lastBugKey = key;

  const isSets = sc.format.type === 'sets';
  const cur = sc.sets[sc.current];
  let tag = '';
  if (sc.over || m.status === 'finished') tag = 'Final';
  else if (isSets) tag = cur.tb ? 'Tie break' : `Set ${sc.current + 1}`;
  else tag = `A ${sc.format.to}`;

  const title = [t.name, m.round || (m.group ? 'Grupo ' + m.group : '')].filter(Boolean).join(' · ');
  const logo = safeUrl(t.logo) || DEFAULT_LOGO;

  const cells = (side) => sc.sets.map((s, i) => {
    const isCur = i === sc.current && !sc.over;
    const val = side === 'A' ? s.a : s.b;
    const won = s.winner === side;
    if (!isSets) return el('div.c.cur', { text: val, 'data-k': side + i });
    if (!isCur && !s.winner) return null;
    return el('div.c', { class: (isCur ? 'cur' : won ? 'won' : 'lost'), text: val, 'data-k': side + i });
  });

  const row = (side, team) => el('div.row', { class: sc.winner === side ? 'winner' : '' },
    el('div.team',
      el('div.name', { text: teamName(team, side === 'A' ? 'Equipo 1' : 'Equipo 2') }),
      ui.players && team?.players ? el('div.players', { text: team.players }) : null),
    el('div.cells', cells(side)));

  clear(bug,
    ui.header && (title || tag) ? el('div.hd',
      el('span.title', { text: title || ' ' }),
      el('span.tag', { text: tag })) : null,
    el('div.body',
      ui.logo ? el('img.logo', { src: logo, alt: '' }) : null,
      el('div.rows', row('A', m.teamA), row('B', m.teamB))),
    ui.footer && (t.venue || t.date) ? el('div.ft', { text: [t.venue, t.date].filter(Boolean).join(' · ') }) : null);

  // Destello en la celda que cambió
  bug.querySelectorAll('.c[data-k]').forEach((c) => {
    const k = m.id + c.dataset.k;
    if (prevCells.has(k) && prevCells.get(k) !== c.textContent) {
      c.classList.add('bump');
    }
    prevCells.set(k, c.textContent);
  });
}

// ───────────── Pantalla de intervalo / minuto ─────────────
function renderBreak(isTimeout) {
  const { live, current, tournament } = V;
  const b = live.brk;
  const key = JSON.stringify([live.brk, live.timeout, isTimeout, current, V.upcoming, V.played, tournament, live.ui.logo]);
  if (key === lastBrkKey) return;
  lastBrkKey = key;
  const t = tournament || {};

  let title = b.title || 'Intervalo';
  if (isTimeout) {
    const team = live.timeout.team === 'A' ? current?.teamA : current?.teamB;
    title = 'Minuto · ' + teamName(team, live.timeout.team === 'A' ? 'Equipo 1' : 'Equipo 2');
  }

  const left = [];
  const right = [];

  if (b.cur && current) {
    const sc = V.score;
    const fin = sc.over || current.status === 'finished';
    left.push(card(fin ? 'Resultado final' : 'Resultado parcial', [
      current.round ? el('div.meta', { text: current.round }) : null,
      resultTable(current, sc),
    ]));
  }

  if (b.next) {
    const list = V.upcoming.slice(0, clampNum(b.nextN, 1, 10, 3));
    if (list.length) {
      left.push(card(list.length > 1 ? 'Próximos partidos' : 'Próximo partido',
        list.map((m) => el('div.fix',
          el('div.fix-meta', { text: [m.when, m.round, m.group ? 'Grupo ' + m.group : ''].filter(Boolean).join(' · ') }),
          el('div.fix-teams',
            el('span', { text: teamName(m.teamA, 'A definir') }),
            el('span.vs', { text: 'vs' }),
            el('span', { text: teamName(m.teamB, 'A definir') }))))));
    }
  }

  if (b.prev) {
    const list = V.played.filter((m) => m.id !== current?.id || !b.cur).slice(0, clampNum(b.prevN, 1, 12, 3));
    if (list.length) {
      left.push(card('Resultados', list.map((m) => {
        const sc = computeScore(m.format, m.log);
        return el('div.res',
          el('span.n', { class: sc.winner === 'A' ? 'w' : '', text: teamName(m.teamA, 'Equipo 1') }),
          el('span.s', { text: shortResult(sc) }),
          el('span.n.r', { class: sc.winner === 'B' ? 'w' : '', text: teamName(m.teamB, 'Equipo 2') }));
      })));
    }
  }

  // Posiciones: solo en torneos (en un partido individual no tienen sentido)
  if (b.table && V.inTournament.length > 1) {
    const groups = groupList(t);
    for (const g of groups) {
      const ms = V.inTournament.filter((m) => (m.group || '') === g);
      const rows = standings(ms);
      if (rows.length < 2 || ms.length < 2) continue;
      const isSets = ms.some((m) => m.format.type === 'sets');
      right.push(card(g ? 'Posiciones · Grupo ' + g : 'Posiciones', [
        el('table.tbl',
          el('thead', el('tr',
            el('th', { text: '' }), el('th.l', { text: 'Equipo' }), el('th', { text: 'PJ' }), el('th', { text: 'PG' }),
            el('th', { text: 'PP' }), isSets ? el('th', { text: 'Sets' }) : null, el('th', { text: 'Dif' }))),
          el('tbody', rows.map((r, i) => el('tr',
            el('td.pos', { text: i + 1 }), el('td.l', { text: r.name }), el('td', { text: r.pj }),
            el('td.b', { text: r.pg }), el('td', { text: r.pp }),
            isSets ? el('td', { text: `${r.sf}-${r.sc}` }) : null,
            el('td', { text: signed(r.tf - r.tc) }))))),
      ]));
    }
  }

  const logo = safeUrl(t.logo) || DEFAULT_LOGO;
  clear(brk,
    el('header',
      live.ui.logo ? el('img.logo', { src: logo, alt: '' }) : null,
      el('div.hgroup',
        el('div.tname', { text: [t.name, t.subtitle].filter(Boolean).join(' · ') || ' ' }),
        el('div.btitle', { text: title })),
      isTimeout ? el('div.clock', { id: 'brk-clock', text: fmtClock(live.timeout.until - store.now()) }) : null),
    el('div.grid', { class: right.length && left.length ? 'two' : '' },
      left.length ? el('div.col', left) : null,
      right.length ? el('div.col', right) : null),
    t.venue || t.date ? el('footer', { text: [t.venue, t.date].filter(Boolean).join(' · ') }) : null);
}

function card(title, children) {
  return el('div.card', el('div.ct', { text: title }), children);
}

function resultTable(m, sc) {
  const isSets = sc.format.type === 'sets';
  const shown = sc.sets.filter((s, i) => s.winner || i === sc.current);
  const line = (side, team) => el('tr', { class: sc.winner === side ? 'w' : '' },
    el('td.l', { text: teamName(team, side === 'A' ? 'Equipo 1' : 'Equipo 2') },
      team?.players ? el('div.pl', { text: team.players }) : null),
    shown.map((s, i) => el('td.sc', {
      class: s.winner === side ? 'won' : (!s.winner && !sc.over ? 'cur' : ''),
      text: side === 'A' ? s.a : s.b,
    })));
  return el('table.rt',
    isSets ? el('thead', el('tr', el('th'), shown.map((s, i) => el('th', { text: s.tb ? 'TB' : 'Set ' + (i + 1) })))) : null,
    el('tbody', line('A', m.teamA), line('B', m.teamB)));
}

function shortResult(sc) {
  if (sc.format.type === 'points') return `${sc.sets[0].a} - ${sc.sets[0].b}`;
  return sc.sets.filter((s) => s.winner).map((s) => `${s.a}-${s.b}`).join('  ');
}

function groupList(t) {
  const declared = String(t.groups || '').split(',').map((s) => s.trim()).filter(Boolean);
  const used = [...new Set(V.inTournament.map((m) => m.group || ''))];
  const all = declared.length ? declared.concat(used.filter((g) => g && !declared.includes(g))) : used;
  return all.length ? all : [''];
}

function signed(n) { return n > 0 ? '+' + n : String(n); }
