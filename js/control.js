// Panel de control: torneos, partidos, escena en el aire, intervalo y apariencia.
import { getStore, autoUpdate, DEMO } from './store.js?v=__V__';
import { watchAll, addEvent, undo, startMatch, finishMatch, setScene, callTimeout, cancelTimeout, nextScheduled } from './data.js?v=__V__';
import { computeScore, formatLabel, normFormat, PRESETS, logFromSets, resultText } from './scoring.js?v=__V__';
import { el, clear, $, teamName, toast, loginGate, connBadge, fmtClock } from './ui.js?v=__V__';

const store = await getStore();
const user = await loginGate(store, $('#gate'), { title: 'Panel de control · Tanteador' });

const app = $('#app');
let V = null;
let selTid = localStorage.getItem('ctl-tid') || '';
let editing = false; // evita re-render mientras se escribe en un campo del panel

const passQ = new URLSearchParams(location.search).has('demo') ? '&demo=1' : '';

// ───────────── Estructura ─────────────
const conn = el('span.conn');
const top = el('header.c-top',
  el('strong', { text: 'Tanteador Pelota Paleta' }), conn, el('div.spacer'),
  el('a.btn.sm', { href: 'tablet.html' + location.search, target: '_blank', rel: 'noopener', text: '📱 Tablet' }),
  el('a.btn.sm', { href: 'overlay.html' + (passQ ? '?demo=1' : ''), target: '_blank', rel: 'noopener', text: '🎥 Overlay' }),
  el('span.muted.small', { text: user.email || '' }),
  el('button.btn.sm.ghost', { text: 'Salir', onclick: () => store.signOut().then(() => location.reload()) }));

const airCol = el('div.col');
const listCol = el('div.col');
clear(app, top, el('div.cols', airCol, listCol));
connBadge(store, conn);

// Panel "en el aire": se construye una vez para no perder el foco de los campos
const preview = el('iframe.preview', { src: 'overlay.html?preview=1&bg=1' + passQ, title: 'Vista previa del overlay' });
const sceneBtns = {
  scorebug: el('button.btn', { text: 'Tanteador', onclick: () => setScene(store, 'scorebug') }),
  break: el('button.btn', { text: 'Intervalo', onclick: () => setScene(store, 'break') }),
  none: el('button.btn', { text: 'Ocultar todo', onclick: () => setScene(store, 'none') }),
};
const curBox = el('div.cur');
const toBox = el('div.row');

const f = (id, attrs) => el('input', { id, ...attrs, onfocus: () => { editing = true; }, onblur: () => { editing = false; render(); } });
const brkTitle = f('brk-title', { placeholder: 'Título (vacío = automático: "Intervalo")', onchange: (e) => store.set('live/brk/title', e.target.value.slice(0, 80)) });
const chk = (path, text) => el('label.chk', el('input', { type: 'checkbox', 'data-path': path, onchange: (e) => store.set('live/' + path, e.target.checked) }), text);
const num = (path, min, max) => el('input.n', { type: 'number', min, max, 'data-path': path, onchange: (e) => store.set('live/' + path, Math.min(max, Math.max(min, parseInt(e.target.value, 10) || min))) });
const range = (path, min, max, step) => el('input', { type: 'range', min, max, step, 'data-path': path, oninput: (e) => store.set('live/' + path, Number(e.target.value)) });
const liveT = el('select', { onchange: (e) => store.set('live/tid', e.target.value) });

clear(airCol,
  el('section.card',
    el('h2', { text: 'En el aire' }),
    preview,
    el('div.scene-row', Object.values(sceneBtns)),
    toBox),
  el('section.card', el('h2', { text: 'Partido en curso' }), curBox),
  el('section.card',
    el('h2', { text: 'Pantalla de intervalo' }),
    el('div.stack',
      el('label', 'Torneo a mostrar cuando no hay partido en curso', liveT),
      brkTitle,
      el('div.opts',
        chk('brk/cur', 'Resultado del partido actual'),
        el('div.row', chk('brk/next', 'Próximos partidos'), num('brk/nextN', 1, 10)),
        el('div.row', chk('brk/prev', 'Partidos jugados'), num('brk/prevN', 1, 12)),
        chk('brk/table', 'Posiciones por grupo (solo torneos con varios partidos)')))),
  el('section.card',
    el('h2', { text: 'Apariencia del overlay' }),
    el('div.stack',
      el('label', 'Tamaño del tanteador', range('ui/scale', 0.5, 1.6, 0.05)),
      el('label', 'Opacidad de los fondos (más bajo = más transparente)', range('ui/opacity', 0.15, 1, 0.01)),
      el('div.opts',
        chk('ui/header', 'Encabezado (torneo · instancia · set)'),
        chk('ui/players', 'Nombres de jugadores'),
        chk('ui/logo', 'Logo del torneo'),
        chk('ui/footer', 'Pie (sede · fecha — se cargan con ✎ en Torneos)')))),
  el('section.card',
    el('h2', { text: 'Copia de seguridad' }),
    el('div.row',
      el('button.btn', { text: '⬇ Exportar todo (JSON)', onclick: exportJSON }),
      el('label.btn.file', 'Importar…', el('input', { type: 'file', accept: 'application/json', onchange: importJSON }))),
    DEMO ? el('p.demo', { text: 'Modo demo: los datos viven solo en este navegador. Configurá Firebase (ver README) para usarlo en la transmisión.' }) : null));

watchAll(store, (v) => { V = v; render(); });
setInterval(() => renderTimeout(), 500);
autoUpdate({ canReload: () => !editing && !document.querySelector('dialog[open]') });

// ───────────── Render ─────────────
function render() {
  if (!V) return;
  if (selTid && !V.tournaments[selTid]) selTid = '';
  if (!selTid) selTid = Object.keys(V.tournaments)[0] || '';
  renderAir();
  renderList();
}

function renderAir() {
  const { live } = V;
  for (const [k, b] of Object.entries(sceneBtns)) b.classList.toggle('on', live.scene === k);
  document.querySelectorAll('#app [data-path]').forEach((inp) => {
    if (inp === document.activeElement) return;
    const val = inp.dataset.path.split('/').reduce((o, k) => o?.[k], live);
    if (inp.type === 'checkbox') inp.checked = !!val; else inp.value = val ?? '';
  });
  if (document.activeElement !== brkTitle) brkTitle.value = live.brk.title || '';
  clear(liveT, el('option', { value: '', text: '—' }),
    Object.entries(V.tournaments).map(([id, t]) => el('option', { value: id, text: t.name || '(sin nombre)', selected: id === live.tid })));

  const m = V.current;
  if (!m) {
    const nx = V.matches.find((x) => x.status !== 'finished');
    clear(curBox, el('p.muted', { text: 'No hay partido en curso.' }),
      nx ? el('button.btn.primary', { text: `▶ Empezar ${teamName(nx.teamA, '?')} vs ${teamName(nx.teamB, '?')}`, onclick: () => startMatch(store, nx) }) : null);
    return;
  }
  const sc = V.score;
  const line = (side, team) => el('div.cl', { class: sc.winner === side ? 'w' : '' },
    el('span.nm', { text: teamName(team, side === 'A' ? 'Equipo 1' : 'Equipo 2') }),
    el('span.ss', sc.sets.map((s, i) => el('b', { class: i === sc.current && !sc.over ? 'cur' : s.winner === side ? 'won' : '', text: side === 'A' ? s.a : s.b }))),
    el('button.btn.sm', { text: '−', onclick: () => addEvent(store, m.id, side.toLowerCase()) }),
    el('button.btn.sm.primary', { text: '+1', disabled: sc.over, onclick: () => addEvent(store, m.id, side) }),
    el('button.btn.sm', { text: 'Minuto', onclick: () => callTimeout(store, side, 60) }));
  const next = nextScheduled(V);
  clear(curBox,
    el('div.muted', { text: [V.tournament?.name, m.round, m.group ? 'Grupo ' + m.group : '', formatLabel(m.format)].filter(Boolean).join(' · ') }),
    line('A', m.teamA), line('B', m.teamB),
    el('div.row',
      el('button.btn.sm', { text: '↶ Deshacer', disabled: !(m.log || '').length, onclick: () => undo(store, m.id) }),
      el('button.btn.sm', { text: '✎ Editar', onclick: () => matchDialog(m) }),
      el('div.spacer'),
      m.status !== 'finished'
        ? el('button.btn.sm.ok', { text: 'Finalizar partido', onclick: () => { if (sc.over || confirm('El partido aún no tiene ganador. ¿Finalizarlo igual?')) finishMatch(store, m); } })
        : next ? el('button.btn.sm.primary', { text: `▶ Próximo: ${teamName(next.teamA, '?')} vs ${teamName(next.teamB, '?')}`, onclick: () => startMatch(store, next) }) : null));
}

function renderTimeout() {
  if (!V) return;
  const t = V.live.timeout;
  const active = t && store.now() < t.until;
  clear(toBox, active ? [
    el('span.tout', { text: `Minuto ${teamName(t.team === 'A' ? V.current?.teamA : V.current?.teamB, t.team)} · ${fmtClock(t.until - store.now())}` }),
    el('button.btn.sm', { text: 'Terminar', onclick: () => cancelTimeout(store) }),
  ] : null);
}

function renderList() {
  if (editing) return;
  const ts = Object.entries(V.tournaments).sort((a, b) => (b[1].createdAt || 0) - (a[1].createdAt || 0));
  const t = selTid ? V.tournaments[selTid] : null;
  const ms = V.matches.filter((m) => (m.tid || '') === selTid);
  const groups = [...new Set(ms.map((m) => m.group || ''))];

  const sel = el('select', { onchange: (e) => { selTid = e.target.value; localStorage.setItem('ctl-tid', selTid); render(); } },
    ts.length ? ts.map(([id, x]) => el('option', { value: id, selected: id === selTid, text: x.name || '(sin nombre)' }))
      : el('option', { value: '', text: 'No hay torneos' }));

  const row = (m, i, arr) => {
    const sc = computeScore(m.format, m.log);
    const isLive = V.live.matchId === m.id;
    return el('div.m', { class: (isLive ? 'live ' : '') + (m.status || 'scheduled') },
      el('div.ord',
        el('button.btn.sm.ghost', { text: '▲', disabled: i === 0, title: 'Subir', onclick: () => swap(m, arr[i - 1]) }),
        el('button.btn.sm.ghost', { text: '▼', disabled: i === arr.length - 1, title: 'Bajar', onclick: () => swap(m, arr[i + 1]) })),
      el('div.info',
        el('div.mt', { text: [m.when, m.round, formatLabel(m.format)].filter(Boolean).join(' · ') }),
        el('div.mn',
          el('span', { class: sc.winner === 'A' ? 'w' : '', text: teamName(m.teamA, 'Equipo 1') }),
          el('span.vs', { text: ' vs ' }),
          el('span', { class: sc.winner === 'B' ? 'w' : '', text: teamName(m.teamB, 'Equipo 2') })),
        (m.log || '').length ? el('div.mr', { text: resultText(sc) }) : null),
      el('span.st', { text: isLive ? 'EN EL AIRE' : m.status === 'finished' ? 'Finalizado' : m.status === 'live' ? 'En juego' : 'Programado' }),
      el('div.acts',
        isLive ? null : el('button.btn.sm.primary', { text: '▶ Al aire', onclick: () => startMatch(store, m) }),
        el('button.btn.sm', { text: '✎', title: 'Editar', onclick: () => matchDialog(m) }),
        el('button.btn.sm.ghost', { text: '✕', title: 'Borrar', onclick: () => delMatch(m) })));
  };

  clear(listCol,
    el('section.card',
      el('h2', { text: 'Torneos' }),
      el('div.row', sel,
        el('button.btn.sm', { text: '✎', title: 'Editar torneo', disabled: !t, onclick: () => tournamentDialog(selTid) }),
        el('button.btn.sm.ghost', { text: '✕', title: 'Borrar torneo', disabled: !t, onclick: delTournament })),
      el('div.row',
        el('button.btn.primary', { text: '+ Nuevo torneo', onclick: () => tournamentDialog(null) }),
        el('button.btn', { text: '+ Partido individual', onclick: quickMatch })),
      t ? el('div.muted.small', { text: [t.subtitle, t.venue, t.date, t.groups ? 'Grupos: ' + t.groups : ''].filter(Boolean).join(' · ') }) : null),
    t ? el('section.card',
      el('div.row', el('h2', { text: `Partidos (${ms.length})` }), el('div.spacer'),
        el('button.btn.sm', { text: 'Carga rápida', onclick: bulkDialog }),
        el('button.btn.sm.primary', { text: '+ Partido', onclick: () => matchDialog(null) })),
      ms.length ? groups.map((g) => {
        const arr = ms.filter((m) => (m.group || '') === g);
        return [groups.length > 1 || g ? el('h3', { text: g ? 'Grupo ' + g : 'Sin grupo' }) : null, arr.map((m, i) => row(m, i, arr))];
      }) : el('p.muted', { text: 'Todavía no hay partidos. Usá "+ Partido" o "Carga rápida".' })) : null);
}

// ───────────── Torneos ─────────────
function tournamentDialog(tid) {
  const t = tid ? V.tournaments[tid] || {} : {};
  const i = (name, label, ph) => el('label', label, el('input', { name, value: t[name] || '', placeholder: ph || '', maxlength: 120 }));
  openDialog(tid ? 'Editar torneo' : 'Nuevo torneo', [
    i('name', 'Nombre', 'FPPBA · Torneo Apertura'),
    el('div.grid2', i('subtitle', 'Categoría / fecha', 'Primera · Fecha 3'), i('groups', 'Grupos (separados por coma)', 'A, B')),
    el('div.grid2', i('venue', 'Sede', 'Club Baskonia Necochea'), i('date', 'Fecha', '18/12/2026')),
    i('logo', 'Logo (URL https:// o images/archivo.jpg)', 'images/LogoCBpelotarisNuevo.jpeg'),
  ], async (fd) => {
    const data = {
      name: fd.name.trim() || 'Torneo', subtitle: fd.subtitle.trim(), groups: fd.groups.trim(),
      venue: fd.venue.trim(), date: fd.date.trim(), logo: fd.logo.trim(),
    };
    if (tid) await store.update('tournaments/' + tid, data);
    else {
      selTid = await store.push('tournaments', { ...data, createdAt: store.now() });
      localStorage.setItem('ctl-tid', selTid);
    }
  });
}

async function delTournament() {
  const t = V.tournaments[selTid];
  const ms = V.matches.filter((m) => m.tid === selTid);
  if (!confirm(`¿Borrar "${t.name}" y sus ${ms.length} partidos? No se puede deshacer (exportá una copia antes).`)) return;
  const up = { ['tournaments/' + selTid]: null };
  ms.forEach((m) => { up['matches/' + m.id] = null; });
  if (ms.some((m) => m.id === V.live.matchId)) { up['live/matchId'] = ''; up['live/scene'] = 'none'; }
  await store.update('', up);
  selTid = '';
}

function quickMatch() {
  openDialog('Partido individual', [
    el('label', 'Título (aparece en el encabezado)', el('input', { name: 'name', placeholder: 'Partido amistoso', maxlength: 120 })),
    el('div.grid2',
      el('label', 'Sede (pie del tanteador)', el('input', { name: 'venue', placeholder: 'Centro Basko Necochea', maxlength: 120 })),
      el('label', 'Fecha (pie del tanteador)', el('input', { name: 'date', placeholder: '18/12/2026', maxlength: 60 }))),
    teamFields({}, {}),
    formatFields(PRESETS.sets12),
  ], async (fd) => {
    const tid = await store.push('tournaments', {
      name: fd.name.trim() || 'Partido', venue: fd.venue.trim(), date: fd.date.trim(), createdAt: store.now(),
    });
    if (fd.venue.trim() || fd.date.trim()) await store.set('live/ui/footer', true);
    const id = await store.push('matches', matchFromForm(fd, { tid, order: 1 }));
    selTid = tid;
    localStorage.setItem('ctl-tid', tid);
    if (confirm('¿Poner este partido al aire ahora?')) await startMatch(store, { id, tid, status: 'scheduled' });
  });
}

// ───────────── Partidos ─────────────
function teamFields(a, b) {
  const i = (name, label, val, ph) => el('label', label, el('input', { name, value: val || '', placeholder: ph, maxlength: 80 }));
  return el('div.grid2',
    el('div.stack.team-a', i('aName', 'Equipo 1', a.name, 'Club / pareja'), i('aPlayers', 'Jugadores', a.players, 'Pérez - Gómez')),
    el('div.stack.team-b', i('bName', 'Equipo 2', b.name, 'Club / pareja'), i('bPlayers', 'Jugadores', b.players, 'López - Díaz')));
}

function formatFields(fmt) {
  fmt = normFormat(fmt);
  const presetKey = Object.entries(PRESETS).find(([, p]) => JSON.stringify(normFormat(p)) === JSON.stringify(fmt))?.[0] || 'custom';
  const wrap = el('div.stack');
  const custom = el('div.grid4',
    el('label.fs', 'Sets a ganar', el('input', { name: 'setsToWin', type: 'number', min: 1, max: 5, value: fmt.setsToWin || 2 })),
    el('label.fs', 'Set a', el('input', { name: 'setTo', type: 'number', min: 1, max: 99, value: fmt.setTo || 12 })),
    el('label.fs', 'Tie break a (0 = no)', el('input', { name: 'tbTo', type: 'number', min: 0, max: 99, value: fmt.tbTo ?? 7 })),
    el('label.fp', 'Partido a', el('input', { name: 'to', type: 'number', min: 1, max: 999, value: fmt.to || 30 })),
    el('label', 'Diferencia mínima', el('input', { name: 'winBy', type: 'number', min: 1, max: 5, value: fmt.winBy || 1 })));
  const typeSel = el('select', { name: 'type' },
    el('option', { value: 'sets', text: 'Por sets', selected: fmt.type === 'sets' }),
    el('option', { value: 'points', text: 'A tantos', selected: fmt.type === 'points' }));
  const sync = () => {
    const isSets = typeSel.value === 'sets';
    custom.querySelectorAll('.fs').forEach((n) => n.classList.toggle('hidden', !isSets));
    custom.querySelectorAll('.fp').forEach((n) => n.classList.toggle('hidden', isSets));
  };
  const preset = el('select', {
    name: 'preset',
    onchange: (e) => {
      const p = PRESETS[e.target.value];
      if (!p) return;
      typeSel.value = p.type;
      for (const k of ['setsToWin', 'setTo', 'tbTo', 'to', 'winBy']) if (p[k] !== undefined) custom.querySelector(`[name=${k}]`).value = p[k];
      sync();
    },
  },
  Object.entries(PRESETS).map(([k, p]) => el('option', { value: k, text: p.label, selected: k === presetKey })),
  el('option', { value: 'custom', text: 'Personalizado…', selected: presetKey === 'custom' }));
  typeSel.addEventListener('change', () => { preset.value = 'custom'; sync(); });
  custom.addEventListener('input', () => { preset.value = 'custom'; });
  sync();
  return clear(wrap, el('div.grid2', el('label', 'Formato', preset), el('label', 'Tipo', typeSel)), custom);
}

function formatFromForm(fd) {
  return fd.type === 'points'
    ? normFormat({ type: 'points', to: fd.to, winBy: fd.winBy })
    : normFormat({ type: 'sets', setTo: fd.setTo, tbTo: fd.tbTo, setsToWin: fd.setsToWin, winBy: fd.winBy });
}

function matchFromForm(fd, base) {
  return {
    tid: base.tid ?? selTid,
    group: (fd.group || '').trim().slice(0, 20),
    round: (fd.round || '').trim().slice(0, 80),
    when: (fd.when || '').trim().slice(0, 30),
    order: base.order ?? 0,
    teamA: { name: fd.aName.trim().slice(0, 80), players: fd.aPlayers.trim().slice(0, 120) },
    teamB: { name: fd.bName.trim().slice(0, 80), players: fd.bPlayers.trim().slice(0, 120) },
    format: formatFromForm(fd),
    log: base.log || '',
    status: base.status || 'scheduled',
    createdAt: base.createdAt || store.now(),
    updatedAt: store.now(),
  };
}

function matchDialog(m) {
  const t = V.tournaments[m?.tid || selTid] || {};
  const groups = String(t.groups || '').split(',').map((s) => s.trim()).filter(Boolean);
  const sc = m ? computeScore(m.format, m.log) : null;
  const nSets = sc ? Math.max(3, sc.sets.length) : 3;
  const resBox = el('div.stack.hidden',
    el('p.muted.small', { text: 'Para sets cargá cada set; para partidos a tantos usá solo la primera fila. Reemplaza el resultado actual.' }),
    Array.from({ length: nSets }, (_, i) => el('div.row.res-row',
      el('span.muted', { text: `Set ${i + 1}` }),
      el('input', { name: 'ra' + i, type: 'number', min: 0, max: 999, value: sc?.sets[i]?.a ?? '' }),
      el('span', { text: '-' }),
      el('input', { name: 'rb' + i, type: 'number', min: 0, max: 999, value: sc?.sets[i]?.b ?? '' }))));
  openDialog(m ? 'Editar partido' : 'Nuevo partido', [
    el('div.grid3',
      el('label', 'Grupo', groups.length
        ? el('select', { name: 'group' }, el('option', { value: '', text: '—' }), groups.map((g) => el('option', { value: g, text: g, selected: m?.group === g })))
        : el('input', { name: 'group', value: m?.group || '', placeholder: 'A', maxlength: 20 })),
      el('label', 'Instancia / ronda', el('input', { name: 'round', value: m?.round || '', placeholder: 'Semifinal', maxlength: 80 })),
      el('label', 'Horario', el('input', { name: 'when', value: m?.when || '', placeholder: '18:30', maxlength: 30 }))),
    teamFields(m?.teamA || {}, m?.teamB || {}),
    formatFields(m?.format || PRESETS.sets12),
    m ? el('div.grid2',
      el('label', 'Estado', el('select', { name: 'status' },
        [['scheduled', 'Programado'], ['live', 'En juego'], ['finished', 'Finalizado']].map(([v, tx]) => el('option', { value: v, text: tx, selected: (m.status || 'scheduled') === v })))),
      el('label.chk', el('input', { type: 'checkbox', name: 'manual', onchange: (e) => resBox.classList.toggle('hidden', !e.target.checked) }), 'Cargar / corregir resultado a mano')) : null,
    resBox,
  ], async (fd) => {
    const base = m ? { ...m } : { order: Math.max(0, ...V.matches.filter((x) => x.tid === selTid).map((x) => x.order || 0)) + 1 };
    if (m && fd.status) base.status = fd.status;
    if (m && fd.manual) {
      const sets = [];
      for (let i = 0; i < nSets; i++) {
        if (fd['ra' + i] === '' && fd['rb' + i] === '') continue;
        sets.push([fd['ra' + i], fd['rb' + i]]);
      }
      base.log = logFromSets(formatFromForm(fd), sets);
      if (computeScore(formatFromForm(fd), base.log).over && base.status !== 'finished' && confirm('El resultado tiene ganador. ¿Marcar el partido como finalizado?')) {
        base.status = 'finished'; base.finishedAt = store.now();
      }
    }
    const data = matchFromForm(fd, base);
    if (base.finishedAt) data.finishedAt = base.finishedAt;
    if (data.status === 'finished' && !data.finishedAt) data.finishedAt = store.now();
    if (m) await store.set('matches/' + m.id, data);
    else await store.push('matches', data);
  });
}

function bulkDialog() {
  const t = V.tournaments[selTid] || {};
  openDialog('Carga rápida de partidos', [
    el('p.muted.small', { text: 'Un partido por línea: "Equipo 1 vs Equipo 2". Opcional: "18:30 | Equipo 1 vs Equipo 2 | Semifinal".' }),
    el('textarea', { name: 'lines', rows: 8, placeholder: 'Baskonia vs Estudiantes\n19:00 | Unión vs Argentino | Fecha 1' }),
    el('label', 'Grupo para todos', el('input', { name: 'group', placeholder: t.groups ? t.groups.split(',')[0].trim() : '', maxlength: 20 })),
    formatFields(PRESETS.sets12),
  ], async (fd) => {
    let order = Math.max(0, ...V.matches.filter((x) => x.tid === selTid).map((x) => x.order || 0));
    const up = {};
    let n = 0;
    for (const raw of fd.lines.split('\n')) {
      const parts = raw.split('|').map((s) => s.trim());
      const vsPart = parts.find((p) => /\s+vs\.?\s+/i.test(p));
      if (!vsPart) continue;
      const [a, b] = vsPart.split(/\s+vs\.?\s+/i);
      const when = parts[0] !== vsPart ? parts[0] : '';
      const round = parts.slice(parts.indexOf(vsPart) + 1).join(' ');
      const id = store.newId('matches');
      up['matches/' + id] = matchFromForm({ ...fd, aName: a, bName: b, aPlayers: '', bPlayers: '', when, round }, { order: ++order });
      n++;
    }
    if (!n) return toast('No se encontró ninguna línea con "vs".');
    await store.update('', up);
    toast(`${n} partidos agregados`);
  });
}

async function swap(a, b) {
  if (!b) return;
  let oa = a.order || 0, ob = b.order || 0;
  if (oa === ob) ob = oa + 1;
  await store.update('', { ['matches/' + a.id + '/order']: ob, ['matches/' + b.id + '/order']: oa });
}

async function delMatch(m) {
  if (!confirm(`¿Borrar ${teamName(m.teamA, '?')} vs ${teamName(m.teamB, '?')}?`)) return;
  const up = { ['matches/' + m.id]: null };
  if (V.live.matchId === m.id) { up['live/matchId'] = ''; up['live/scene'] = 'none'; }
  await store.update('', up);
}

// ───────────── Diálogo genérico ─────────────
function openDialog(title, fields, onSave) {
  const err = el('div.err');
  const form = el('form.stack', { method: 'dialog' }, fields, err,
    el('div.dlg-actions',
      el('button.btn', { type: 'button', text: 'Cancelar', onclick: () => dlg.close() }),
      el('button.btn.primary', { type: 'submit', text: 'Guardar' })));
  const dlg = el('dialog', el('h2', { text: title }), form);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = {};
    for (const n of form.elements) {
      if (!n.name) continue;
      fd[n.name] = n.type === 'checkbox' ? n.checked : n.value;
    }
    try { await onSave(fd); dlg.close(); }
    catch (ex) { console.error(ex); err.textContent = 'No se pudo guardar: ' + (ex.message || ex); }
  });
  dlg.addEventListener('close', () => { dlg.remove(); editing = false; render(); });
  document.body.append(dlg);
  editing = true;
  dlg.showModal();
}

// ───────────── Copias de seguridad ─────────────
function exportJSON() {
  const out = { exportedAt: new Date().toISOString(), tournaments: V.tournaments, matches: {}, live: V.live };
  V.matches.forEach(({ id, ...m }) => { out.matches[id] = m; });
  const blob = new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' });
  const a = el('a', { download: `tanteador-${new Date().toISOString().slice(0, 10)}.json` });
  a.href = URL.createObjectURL(blob);
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

async function importJSON(e) {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (typeof data !== 'object' || !data.matches || !data.tournaments) throw new Error('El archivo no parece una copia del tanteador.');
    if (!confirm(`Importar ${Object.keys(data.tournaments).length} torneos y ${Object.keys(data.matches).length} partidos. Se REEMPLAZA todo lo actual. ¿Continuar?`)) return;
    const matches = {};
    for (const [id, m] of Object.entries(data.matches)) {
      if (!/^[\w-]{1,40}$/.test(id)) continue;
      matches[id] = matchFromForm({
        group: m.group, round: m.round, when: m.when,
        aName: m.teamA?.name || '', aPlayers: m.teamA?.players || '',
        bName: m.teamB?.name || '', bPlayers: m.teamB?.players || '',
        type: m.format?.type, ...m.format,
      }, { tid: m.tid || '', order: m.order || 0, log: String(m.log || '').replace(/[^ABab]/g, '').slice(0, 2000), status: m.status, createdAt: m.createdAt });
      if (m.finishedAt) matches[id].finishedAt = m.finishedAt;
    }
    await store.update('', { tournaments: data.tournaments, matches, 'live/matchId': '', 'live/scene': 'none' });
    toast('Copia importada');
  } catch (ex) { alert('No se pudo importar: ' + ex.message); }
}
