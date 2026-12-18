// Helpers de DOM seguros: todo el texto se inserta con textContent (nunca innerHTML),
// así un nombre de equipo como "<script>" se muestra tal cual y no se ejecuta.

export function el(tag, attrs, ...children) {
  const [name, ...classes] = tag.split('.');
  const n = document.createElement(name || 'div');
  if (classes.length) n.className = classes.join(' ');
  // El 2º argumento es opcional: si es un nodo, texto o lista, es un hijo más.
  if (attrs !== null && attrs !== undefined && (typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs))) {
    children.unshift(attrs);
    attrs = null;
  }
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') n.className += (n.className ? ' ' : '') + v;
      else if (k === 'text') n.textContent = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(n.style, v);
      else if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2), v);
      else if (k === 'src' || k === 'href') { const u = safeUrl(v); if (u) n.setAttribute(k, u); }
      else if (v === true) n.setAttribute(k, '');
      else n.setAttribute(k, String(v));
    }
  }
  append(n, children);
  return n;
}

function append(n, children) {
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    n.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

export function clear(n, ...children) {
  n.replaceChildren();
  append(n, children);
  return n;
}

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

/** Solo permite imágenes https:// o rutas relativas del propio sitio. */
export function safeUrl(u) {
  u = String(u || '').trim();
  if (!u) return '';
  if (/^https:\/\//i.test(u)) return u;
  if (/^[a-z][a-z0-9+.-]*:/i.test(u) || u.startsWith('//')) return ''; // javascript:, data:, http:, etc.
  return u;
}

export function teamName(t, fallback) {
  return (t && String(t.name || '').trim()) || fallback;
}

export function fmtClock(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}

export function toast(msg, ms = 2200) {
  let box = document.getElementById('toasts');
  if (!box) { box = el('div', { id: 'toasts' }); document.body.append(box); }
  const t = el('div.toast', { text: msg });
  box.append(t);
  setTimeout(() => t.classList.add('out'), ms);
  setTimeout(() => t.remove(), ms + 400);
}

/** Pantalla de login compartida por tablet y panel. Resuelve con el usuario admin. */
export function loginGate(store, root, { title }) {
  return new Promise((resolve) => {
    let resolved = false;
    store.onAuth((user) => {
      if (user && user.admin) {
        document.body.classList.remove('locked');
        clear(root);
        if (!resolved) { resolved = true; resolve(user); }
        return;
      }
      document.body.classList.add('locked');
      const err = el('div.err');
      const email = el('input', { type: 'email', placeholder: 'Email', autocomplete: 'username', required: true });
      const pass = el('input', { type: 'password', placeholder: 'Contraseña', autocomplete: 'current-password', required: !store.demo });
      const form = el('form.login', {
        onsubmit: async (e) => {
          e.preventDefault();
          err.textContent = '';
          try { await store.signIn(email.value.trim(), pass.value); }
          catch (ex) { err.textContent = 'No se pudo ingresar: revisá email y contraseña.'; console.warn(ex); }
        },
      },
      el('h1', { text: title }),
      store.demo ? el('p.demo', { text: 'Modo demo: los datos se guardan solo en este navegador. Ingresá cualquier email.' }) : null,
      user && !user.admin ? el('p.err', { text: `La cuenta ${user.email} no está autorizada como operador.` }) : null,
      email, pass, err,
      el('button.btn.primary', { type: 'submit', text: 'Ingresar' }),
      user ? el('button.btn', { type: 'button', text: 'Cerrar sesión', onclick: () => store.signOut() }) : null);
      clear(root, form);
      if (user && !user.admin) return;
      email.focus();
    });
  });
}

export function connBadge(store, node) {
  store.onConnection((ok) => {
    node.textContent = store.demo ? 'DEMO' : ok ? 'Conectado' : 'Sin conexión';
    node.className = 'conn ' + (store.demo ? 'demo' : ok ? 'ok' : 'bad');
  });
}
