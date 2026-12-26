'use strict';
/* נפרדים: האתר, לכל הצוותים. חניך נכנס בקישור אישי (?u=…), המנהל ב-#admin. */

let API = window.TBF_API || '';
const TZ = 'Asia/Jerusalem';
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ls = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* full or blocked */ } },
  del(k) { try { localStorage.removeItem(k); } catch (e) { /* blocked */ } },
  json(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
};

const QS = new URLSearchParams(location.search);
const IS_ADMIN = location.hash === '#admin' || QS.has('admin');
let TOKEN = QS.get('u') || ls.get('tbf_u') || '';
if (QS.get('u')) ls.set('tbf_u', QS.get('u'));
// Keep the personal link in the address, so "Add to Home Screen" saves an icon that opens it.
if (TOKEN && !IS_ADMIN && !QS.get('u') && history.replaceState) {
  try { history.replaceState(null, '', location.pathname + '?u=' + encodeURIComponent(TOKEN)); } catch (e) { /* fine */ }
}
let SKEW = 0; // server clock minus this phone's clock
const serverNow = () => Date.now() + SKEW;

// ---------- icons ----------
const sv = (inner, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${inner}</svg>`;
const I = {
  pen: sv('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>'),
  letter: sv('<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="m3.5 6.5 8.5 6.5 8.5-6.5"/>'),
  card: sv('<rect x="5" y="2.8" width="14" height="18.4" rx="2.6"/><path d="M12 8l1.3 2.7 2.7 1.3-2.7 1.3L12 16l-1.3-2.7L8 12l2.7-1.3Z"/>'),
  stack: sv('<rect x="7.5" y="7" width="13" height="14.5" rx="2.5"/><path d="M4 16.5V6a2.5 2.5 0 0 1 2.5-2.5H15"/>'),
  sent: sv('<path d="M21 3 10 14"/><path d="m21 3-7 18-4-7-7-4Z"/>'),
  people: sv('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8"/><path d="M18.5 14.3A6.5 6.5 0 0 1 21.5 20"/>'),
  clock: sv('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  grid: sv('<rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/>'),
  camera: sv('<path d="M4 8h3l2-2.5h6L17 8h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13.5" r="3.5"/>'),
  mic: sv('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0"/><path d="M12 17.5V21"/>'),
  stop: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2.5" fill="currentColor"/></svg>',
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5Z" fill="currentColor"/></svg>',
  pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6.5" y="5" width="4" height="14" rx="1.2" fill="currentColor"/><rect x="13.5" y="5" width="4" height="14" rx="1.2" fill="currentColor"/></svg>',
  heart: sv('<path d="M12 20.5s-7.5-4.6-9.2-9.4C1.6 7.6 3.9 4 7.4 4c2 0 3.5 1.1 4.6 2.7C13.1 5.1 14.6 4 16.6 4c3.5 0 5.8 3.6 4.6 7.1-1.7 4.8-9.2 9.4-9.2 9.4Z"/>'),
  wa: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.2A9.7 9.7 0 0 0 3.6 16.8L2.3 21.7l5-1.3A9.7 9.7 0 1 0 12 2.2Zm0 17.7a8 8 0 0 1-4.1-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8 8 0 1 1 12 19.9Zm4.4-6c-.2-.1-1.4-.7-1.7-.8-.2-.1-.4-.1-.5.1l-.8.9c-.1.2-.3.2-.5.1a6.5 6.5 0 0 1-3.2-2.8c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.5-.4h-.5a.9.9 0 0 0-.6.3 2.7 2.7 0 0 0-.9 2c0 1.2.9 2.4 1 2.5.1.2 1.7 2.6 4.2 3.7 1.6.7 2.2.7 3 .6.5-.1 1.4-.6 1.6-1.1.2-.6.2-1 .1-1.1l-.4-.3Z"/></svg>',
  copy: sv('<rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>'),
  more: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="19" cy="12" r="1.9"/></svg>',
  x: sv('<path d="M6 6l12 12M18 6 6 18"/>'),
  file: sv('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z"/><path d="M14 3v5h5"/><path d="M12 11.5v6m-3-3 3 3 3-3"/>')
};

// ---------- formatting ----------
const fmt = (ms, o) => new Intl.DateTimeFormat('he-IL', Object.assign({ timeZone: TZ }, o)).format(new Date(ms));
const dayKey = ms => fmt(ms, { year: 'numeric', month: '2-digit', day: '2-digit' });
const hhmm = ms => fmt(ms, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
function when(ms) {
  const now = serverNow();
  if (dayKey(ms) === dayKey(now)) return `היום ב־${hhmm(ms)}`;
  if (dayKey(ms) === dayKey(now + 864e5)) return `מחר ב־${hhmm(ms)}`;
  if (ms - now < 6 * 864e5 && ms > now) return `ב${fmt(ms, { weekday: 'long' })} ב־${hhmm(ms)}`;
  return `ב־${fmt(ms, { day: 'numeric', month: 'numeric' })} ב־${hhmm(ms)}`;
}
const dateShort = ms => `${fmt(ms, { weekday: 'short' })} · ${fmt(ms, { day: 'numeric', month: 'numeric' })}`;
const dateLong = ms => fmt(ms, { day: 'numeric', month: 'numeric', year: 'numeric' });
function ago(ms) {
  const s = Math.max(0, (serverNow() - ms) / 1000);
  if (s < 60) return 'עכשיו';
  if (s < 3600) return `לפני ${Math.round(s / 60)} דק׳`;
  if (dayKey(ms) === dayKey(serverNow())) return `היום ב־${hhmm(ms)}`;
  return dateShort(ms);
}
function fmtDur(s) {
  s = Math.max(0, Math.round(Number(s) || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
function countdown(ms) {
  let s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400); s -= d * 86400;
  const h = Math.floor(s / 3600); s -= h * 3600;
  const m = Math.floor(s / 60); s -= m * 60;
  const p = n => String(n).padStart(2, '0');
  return `${p(h + d * 24)}:${p(m)}:${p(s)}`;
}
const plural = (n, one, many) => (n === 1 ? one : `${n} ${many}`);
function initials(name) {
  const w = String(name || '?').trim().split(/\s+/);
  return w.length > 1 ? w[0].charAt(0) + w[1].charAt(0) : w[0].charAt(0);
}
function hue(id) {
  const m = /^p(\d+)$/.exec(id || '');
  if (m) return Math.round((+m[1] * 137.508 + 200) % 360);
  let h = 0; for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h % 360;
}
const av = (id, name, cls = '') => `<span class="av ${cls}" style="--h:${hue(id)}">${esc(initials(name))}</span>`;
const snip = (s, n = 90) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };

// ---------- server ----------
const ERRS = {
  unauthorized: 'הקישור לא תקין או שהוחלף. בקשו קישור חדש מהמנהל.',
  closed: 'שלב הכתיבה נסגר, אי אפשר לשנות יותר.',
  empty: 'הקלף ריק.',
  bad_type: 'סוג הקובץ לא נתמך.',
  too_big: 'הקובץ גדול מדי.',
  bad_target: 'אי אפשר לכתוב לאדם הזה.',
  not_open: 'הקלף הזה עוד לא נפתח.',
  forbidden: 'אין גישה לקובץ הזה.',
  not_found: 'לא נמצא.',
  network: 'אין חיבור לאינטרנט. נסו שוב.',
  timeout: 'השרת לא ענה בזמן. נסו שוב.',
  short: 'הסיסמה קצרה מדי (לפחות 4 תווים).',
  push_denied: 'ההתראות נחסמו. אפשר לאפשר אותן בהגדרות של הטלפון.',
  push_dismissed: 'לא אישרת התראות. אפשר לנסות שוב.',
  no_push: 'השרת עוד לא מוכן להתראות.',
  bad_endpoint: 'הטלפון הזה לא נתמך בהתראות.',
  no_subs: 'ההתראות לא פעילות בטלפון הזה.',
  exists: 'כבר הוגדרה סיסמת מנהל.',
  no_api: 'האתר עוד לא מחובר לשרת.',
  bad_time: 'שעה לא תקינה.',
  no_name: 'צריך שם.',
  busy: 'השרת עמוס כרגע. נסו שוב בעוד רגע.',
  server: 'תקלה בשרת. נסו שוב בעוד רגע.',
  pw_taken: 'הסיסמה הזו כבר בשימוש. בוחרים אחרת.',
  shared: 'איש הסגל הזה משויך גם לצוותים אחרים. רק המנהל הראשי יכול לשנות את זה.',
  not_empty: 'יש בצוות הזה חניכים. מסירים אותם קודם.',
  last_team: 'אי אפשר למחוק את הצוות האחרון.',
  confirm: 'השם לא תואם. הצוות לא נמחק.',
  bad_action: 'צריך לעדכן את קוד השרת כדי להשתמש בזה.'
};
function E(code, message) { const e = new Error(message || code); e.code = code; return e; }
const errMsg = e => (e && (ERRS[e.code] || (e.message && e.message !== e.code && e.message))) || 'משהו השתבש. נסו שוב.';

async function api(a, body = {}, opt = {}) {
  if (!API) throw E('no_api');
  if (a.indexOf('adm') === 0 && a !== 'adm.claim' && IS_ADMIN && A.team && body.team == null) body = Object.assign({ team: A.team }, body);
  const ac = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const to = ac && setTimeout(() => ac.abort(), opt.timeout || 30000);
  let r, j;
  try {
    r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign({ a }, body)), signal: ac && ac.signal, cache: 'no-store', redirect: 'follow' });
    j = await r.json();
  } catch (e) {
    // An answer that isn't JSON (Google's own error page) is the server's trouble, not the connection's.
    throw E(e && e.name === 'AbortError' ? 'timeout' : r && e instanceof SyntaxError ? 'server' : 'network');
  } finally { if (to) clearTimeout(to); }
  if (!j || !j.ok) {
    if (j && j.error === 'server') console.warn('server error:', j.message);
    throw E((j && j.error) || 'server', j && j.message);
  }
  if (j.now) SKEW = j.now - Date.now();
  return j;
}

function b64(blob) {
  return new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onload = () => res(String(fr.result).split(',')[1] || '');
    fr.onerror = () => rej(fr.error);
    fr.readAsDataURL(blob);
  });
}
function b64ToBlob(data, mime) {
  const bin = atob(data), n = bin.length, u = new Uint8Array(n);
  for (let i = 0; i < n; i++) u[i] = bin.charCodeAt(i);
  return new Blob([u], { type: mime || 'application/octet-stream' });
}

// Photos and recordings: fetched once through the server, kept on the phone.
const Media = {
  mem: new Map(),
  key: id => 'https://tbf.media/' + encodeURIComponent(id),
  async cache() { try { return typeof caches !== 'undefined' ? await caches.open('tbf-media-v1') : null; } catch (e) { return null; } },
  async getBlob(id, adm) {
    const c = await this.cache();
    if (c) { try { const hit = await c.match(this.key(id)); if (hit) return await hit.blob(); } catch (e) { /* miss */ } }
    const r = adm ? await api('adm.media', { pw: A.pw, id }, { timeout: 90000 }) : await api('media', { t: TOKEN, id }, { timeout: 90000 });
    const blob = b64ToBlob(r.data, r.mime);
    if (c) { try { await c.put(this.key(id), new Response(blob, { headers: { 'Content-Type': r.mime } })); } catch (e) { /* full */ } }
    return blob;
  },
  url(id, adm) {
    if (!this.mem.has(id)) {
      const p = this.getBlob(id, adm).then(b => URL.createObjectURL(b));
      p.catch(() => this.mem.delete(id));
      this.mem.set(id, p);
    }
    return this.mem.get(id);
  },
  async blob(id, adm) { const u = await this.url(id, adm); return (await fetch(u)).blob(); },
  put(id, blob) {
    this.mem.set(id, Promise.resolve(URL.createObjectURL(blob)));
    this.cache().then(c => c && c.put(this.key(id), new Response(blob, { headers: { 'Content-Type': blob.type || 'application/octet-stream' } }))).catch(() => {});
  }
};

// ---------- shared UI ----------
let toastT = null;
function toast(msg, bad) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.toggle('bad', !!bad);
  t.classList.add('on');
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove('on'), bad ? 4200 : 2400);
}
function banner(msg) { $('#banner').innerHTML = msg ? `<div class="banner" role="status">${esc(msg)}</div>` : ''; }

let SHEET = null;
function openSheet(html, opt = {}) {
  closeSheet(true);
  const scrim = document.createElement('div');
  scrim.className = 'scrim';
  const sh = document.createElement('div');
  sh.className = 'sheet' + (opt.full ? ' full' : '') + (opt.dark ? ' dark' : '');
  sh.setAttribute('role', 'dialog');
  sh.setAttribute('aria-modal', 'true');
  sh.innerHTML = html;
  document.body.append(scrim, sh);
  document.documentElement.style.overflow = 'hidden';
  SHEET = { scrim, sh, opt };
  requestAnimationFrame(() => requestAnimationFrame(() => { scrim.classList.add('on'); sh.classList.add('on'); }));
  scrim.addEventListener('click', () => closeSheet());
  return sh;
}
function closeSheet(force) {
  if (!SHEET) return;
  if (!force && SHEET.opt.beforeClose && SHEET.opt.beforeClose() === false) return;
  const { scrim, sh, opt } = SHEET;
  SHEET = null;
  scrim.classList.remove('on');
  sh.classList.remove('on');
  document.documentElement.style.overflow = '';
  stopPlayers(sh);
  setTimeout(() => { scrim.remove(); sh.remove(); }, 340);
  if (opt.onClose) opt.onClose();
}
document.addEventListener('keydown', e => { if (e.key === 'Escape') { if ($('.lightbox')) $('.lightbox').remove(); else closeSheet(); } });

function lightbox(src) {
  const d = document.createElement('div');
  d.className = 'lightbox';
  d.innerHTML = `<img alt="" src="${esc(src)}"><button class="iconbtn" aria-label="סגירה">${I.x}</button>`;
  d.addEventListener('click', () => d.remove());
  document.body.appendChild(d);
}

function confetti(n = 90) {
  const box = document.createElement('div');
  box.className = 'confetti';
  const cols = ['#ecc77f', '#f9e5b0', '#ff6b8e', '#7fa8ff', '#ffffff', '#c49bff'];
  for (let i = 0; i < n; i++) {
    const p = document.createElement('i');
    p.style.left = Math.random() * 100 + '%';
    p.style.background = cols[i % cols.length];
    p.style.animationDuration = 2.4 + Math.random() * 2.2 + 's';
    p.style.animationDelay = Math.random() * 0.6 + 's';
    p.style.transform = `rotate(${Math.random() * 360}deg)`;
    box.appendChild(p);
  }
  document.body.appendChild(box);
  setTimeout(() => box.remove(), 5500);
}

const APP_NAME = 'רגעים';
const COURSE = 'קורס 47';
const COURSE_DATES = '18.6.2026 – 30.12.2026';   // on the PDF cover
const COURSE_QUOTE = { lines: ['עוֹד חוֹזֵר הַנִּגּוּן שֶׁזָּנַחְתָּ לַשָּׁוְא', 'וְהַדֶּרֶךְ עוֹדֶנָּה נִפְקַחַת לָאֹרֶךְ'], by: 'נתן אלתרמן' };
function setHeader(eyebrow, title, chips) {
  $('#eyebrow').textContent = eyebrow || '';
  $('#title').textContent = title || COURSE;
  document.title = APP_NAME;
  $('#chips').innerHTML = chips ? chips + '<button class="chip rfb" data-act="refresh" aria-label="רענון"><span class="ic">↻</span>רענון</button>' : '';
}

// Refresh: the button in the header, or pulling down from the top of the screen.
let refreshing = false;
async function userRefresh(show) {
  if (refreshing) return false;
  refreshing = true;
  const chip = $('.rfb');
  if (chip) chip.classList.add('on');
  if (show) show('מרענן…', true);
  banner('');
  try {
    if (IS_ADMIN) { if (A.d) await A.load(true); else location.reload(); }
    else { if (T.d && TOKEN && API) await T.load(); else location.reload(); }
  } catch (e) { /* load shows its own message */ }
  const bad = !!$('#banner').textContent.trim();
  if (show) show(bad ? 'אין חיבור' : 'עודכן ✓', false, !bad);
  else toast(bad ? 'אין חיבור כרגע' : 'עודכן ✓', bad);
  const c2 = $('.rfb');
  if (c2) c2.classList.remove('on');
  refreshing = false;
  return !bad;
}
(function pullToRefresh() {
  const PULL = 64;
  let y0 = null, dist = 0;
  const ptr = document.createElement('div');
  ptr.id = 'ptr';
  ptr.innerHTML = '<span class="ic">↻</span><span class="tx"></span>';
  document.body.appendChild(ptr);
  const show = (d, txt, spin, ok) => {
    ptr.style.transform = `translate(-50%,${Math.min(d, PULL + 20) - 50}px)`;
    ptr.style.opacity = Math.min(1, d / PULL);
    ptr.querySelector('.ic').style.transform = spin ? '' : `rotate(${d * 4}deg)`;
    ptr.classList.toggle('on', !!spin);
    ptr.classList.toggle('ok', !!ok);
    ptr.querySelector('.tx').textContent = txt;
  };
  const hide = () => {
    ptr.style.transition = 'transform .25s, opacity .25s';
    ptr.style.transform = 'translate(-50%,-60px)';
    ptr.style.opacity = 0;
    ptr.classList.remove('on', 'ok');
    setTimeout(() => { ptr.style.transition = ''; }, 260);
  };
  const atTop = () => (window.scrollY || document.documentElement.scrollTop || 0) <= 2;
  // Not while a sheet (a card being written, settings) is open, or a card is turning over.
  const can = () => !refreshing && !SHEET && !(T.flipping) && (IS_ADMIN ? !!A.d : !!T.d);
  document.addEventListener('touchstart', e => {
    y0 = can() && atTop() && e.touches.length === 1 ? e.touches[0].clientY : null;
    dist = 0;
  }, { passive: true });
  document.addEventListener('touchmove', e => {
    if (y0 == null) return;
    dist = (e.touches[0].clientY - y0) * 0.5;
    if (dist <= 0 || !atTop()) { dist = 0; return hide(); }
    show(dist, dist >= PULL ? 'לשחרר לרענון' : 'למשוך לרענון');
  }, { passive: true });
  document.addEventListener('touchcancel', () => { if (y0 != null) { y0 = null; hide(); } });
  document.addEventListener('touchend', async () => {
    if (y0 == null) return;
    y0 = null;
    if (dist < PULL) return hide();
    const ok = await userRefresh((txt, spin, good) => show(PULL, txt, spin, good));
    setTimeout(hide, ok ? 900 : 1800);
  });
})();
// The name under the icon on the home screen, and in the phone's notification settings.
function appName() { return APP_NAME; }
function setTabs(list, cur, badges = {}) {
  const nav = $('#tabs');
  if (!list || list.length < 2) { nav.hidden = true; document.body.classList.add('notabs'); return; }
  nav.hidden = false;
  document.body.classList.remove('notabs');
  nav.innerHTML = list.map(([k, label, icon]) => `<button data-act="tab" data-tab="${k}" class="${k === cur ? 'on' : ''}" ${k === cur ? 'aria-current="page"' : ''}>${icon}<span>${label}</span>${badges[k] ? `<span class="badge">${badges[k]}</span>` : ''}</button>`).join('');
}
// A short fade only when the screen changes. Redrawing the same screen (after a save, a refresh) shows at once.
let VIEW = null;
function main(html, view) {
  const m = $('#app'), key = view == null ? html.slice(0, 60) : view;
  m.innerHTML = html;
  if (key === VIEW) return;
  VIEW = key;
  m.classList.remove('fade');
  void m.offsetWidth;
  m.classList.add('fade');
}

// Card faces and pieces
const PIN = '<div class="pin"><img src="icons/pin-bird.png" alt=""></div>';
const backInner = (title, small) => `${PIN}<div class="lbl">${esc(COURSE)}${small ? `<small>${esc(small)}</small>` : ''}</div>`;
const miniBack = () => `<div class="face back mb">${PIN}</div>`;

function photosHTML(ids) {
  if (!ids || !ids.length) return '';
  return `<div class="photos-r n${Math.min(ids.length, 3)}">${ids.map(id => `<button class="ph shimmer" data-act="zoom" aria-label="הגדלת התמונה"><img data-mid="${esc(id)}" alt=""></button>`).join('')}</div>`;
}
function playerHTML(id, dur) {
  return `<div class="player" data-mid="${esc(id)}" data-dur="${dur || ''}"><button class="pb" data-act="play" aria-label="השמעת ההקלטה" disabled>${I.play}</button><div class="bar"><i></i></div><span class="tm">${dur ? fmtDur(dur) : '—'}</span><span class="lbl">הקלטה</span></div>`;
}

// Hook up photos and recordings in a block of HTML.
function hydrate(root, adm) {
  $$('img[data-mid]', root).forEach(img => {
    if (img.dataset.done) return;
    img.dataset.done = 1;
    Media.url(img.dataset.mid, adm).then(u => {
      img.onload = () => { img.classList.add('on'); const p = img.closest('.ph'); if (p) p.classList.remove('shimmer'); };
      img.src = u;
    }).catch(() => { const p = img.closest('.ph'); if (p) { p.classList.remove('shimmer'); p.style.display = 'none'; } });
  });
  $$('.player[data-mid]', root).forEach(el => preparePlayer(el, () => Media.url(el.dataset.mid, adm)));
}

// Players load their file first, so pressing play starts at once (iPhone needs that).
const PLAYERS = new Set();
function preparePlayer(el, getUrl) {
  if (el._audio) return;
  const btn = $('.pb', el), bar = $('.bar i', el), tm = $('.tm', el);
  const audio = new Audio();
  audio.preload = 'auto';
  el._audio = audio;
  PLAYERS.add(audio);
  const durKnown = () => (isFinite(audio.duration) && audio.duration > 0 ? audio.duration : Number(el.dataset.dur) || 0);
  audio.addEventListener('timeupdate', () => {
    const d = durKnown();
    bar.style.width = d ? Math.min(100, (audio.currentTime / d) * 100) + '%' : '0';
    tm.textContent = fmtDur(audio.currentTime);
  });
  audio.addEventListener('loadedmetadata', () => { if (!audio.currentTime) tm.textContent = fmtDur(durKnown()); });
  audio.addEventListener('play', () => { btn.innerHTML = I.pause; btn.setAttribute('aria-label', 'עצירה'); });
  audio.addEventListener('pause', () => { btn.innerHTML = I.play; btn.setAttribute('aria-label', 'השמעת ההקלטה'); });
  audio.addEventListener('ended', () => { bar.style.width = '0'; tm.textContent = fmtDur(durKnown()); });
  Promise.resolve(getUrl()).then(u => { audio.src = u; btn.disabled = false; }).catch(() => { tm.textContent = 'לא נטען'; });
}
function togglePlay(btn) {
  const el = btn.closest('.player'), a = el && el._audio;
  if (!a || !a.src) return;
  if (a.paused) {
    PLAYERS.forEach(o => { if (o !== a && !o.paused) o.pause(); });
    const p = a.play();
    if (p && p.catch) p.catch(() => toast('לא הצלחתי לנגן את ההקלטה', true));
  } else a.pause();
}
function stopPlayers(root) {
  $$('.player', root || document).forEach(el => { if (el._audio) { el._audio.pause(); PLAYERS.delete(el._audio); } });
}

// ---------- images ----------
async function compressImage(file, max = 1600, q = 0.84) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('decode')); i.src = url; });
    let w = img.naturalWidth, h = img.naturalHeight;
    const s = Math.min(1, max / Math.max(w, h));
    w = Math.max(1, Math.round(w * s)); h = Math.max(1, Math.round(h * s));
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    const out = await new Promise(res => c.toBlob(res, 'image/jpeg', q));
    if (!out) throw new Error('encode');
    return out;
  } finally { URL.revokeObjectURL(url); }
}

// ---------- PDF: make it, then save or share on a second tap ----------
const PdfUI = {
  blob: null, name: '', busy: false,
  html(id) {
    if (this.blob && this.for === id) return `<div class="btns"><button class="btn" data-act="pdfSave">${I.file}שמירת הקובץ</button></div><p class="note">בטלפון: אחרי הלחיצה בוחרים ״שמירה בקבצים״.</p>`;
    return `<div class="btns"><button class="btn" data-act="pdfMake" data-for="${esc(id)}">יצירת קובץ PDF</button></div><p class="note" id="pdfProg"></p>`;
  },
  async make(btn, build) {
    if (this.busy) return;
    this.busy = true;
    btn.disabled = true;
    const prog = $('#pdfProg');
    try {
      const { blob, name } = await build(t => { if (prog) prog.textContent = t; btn.innerHTML = `<div class="spinner dk"></div> ${esc(t)}`; });
      this.blob = blob; this.name = name; this.for = btn.dataset.for;
      const box = btn.closest('.btns');
      if (box) box.outerHTML = this.html(this.for);
      if (prog) prog.remove();
      toast('הקובץ מוכן ✓');
    } catch (e) {
      console.error(e);
      toast('לא הצלחתי ליצור את הקובץ. ' + errMsg(e), true);
      btn.disabled = false;
      btn.textContent = 'יצירת קובץ PDF';
    } finally { this.busy = false; }
  },
  async save() {
    if (!this.blob) return;
    const file = new File([this.blob], this.name, { type: 'application/pdf' });
    const touch = navigator.maxTouchPoints > 0;
    if (touch && navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: this.name }); return; }
      catch (e) { if (e && e.name === 'AbortError') return; }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(this.blob);
    a.download = this.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
};
// ======================================================================
// Backup: one HTML file with every card and photo, readable in any browser.
// The letters to self are not in it: no admin sees them.
// ======================================================================
const Backup = {
  busy: false,
  async run(btn) {
    if (this.busy) return;
    this.busy = true;
    const label = btn.textContent;
    const say = t => { btn.textContent = t; };
    btn.disabled = true;
    try {
      say('אוסף נתונים…');
      const ids = A.sup() && A.teams().length ? A.teams().map(t => t.id) : [A.tid()];
      const teams = [];
      for (const id of ids) {
        const r = await api('adm', { pw: A.pw, team: id }, { timeout: 90000 });
        const t = (r.teams || []).find(x => x.id === id) || { id, name: '', title: r.title };
        teams.push({ id, name: t.name, title: t.title || r.title, phase: r.phase, people: r.people, cards: r.cards });
      }
      const jobs = [];
      teams.forEach(t => t.cards.forEach(c => [...(c.photos || []), ...(c.audio ? [c.audio] : [])].forEach(m => jobs.push({ m, team: t.id }))));
      const media = {};
      let done = 0, failed = 0, i = 0;
      say(`מוריד תמונות 0/${jobs.length}`);
      const worker = async () => {
        while (i < jobs.length) {
          const j = jobs[i++];
          try {
            const r = await api('adm.media', { pw: A.pw, id: j.m, team: j.team }, { timeout: 90000 });
            media[j.m] = `data:${r.mime};base64,${r.data}`;
          } catch (e) { failed++; }
          say(`מוריד תמונות ${++done}/${jobs.length}`);
        }
      };
      await Promise.all([worker(), worker(), worker(), worker()]);
      say('מכין את הקובץ…');
      const blob = new Blob([this.html(teams, media)], { type: 'text/html' });
      const day = new Date(serverNow()).toISOString().slice(0, 10);
      if (await this.save(blob, `regaim-backup-${day}.html`) === false) return;
      const n = teams.reduce((a, t) => a + t.cards.length, 0);
      toast(failed ? `הגיבוי נשמר, ${n} קלפים. ${failed} קבצים לא ירדו, כדאי לנסות שוב.` : `הגיבוי נשמר ✓ ${n} קלפים`, !!failed);
    } catch (e) {
      toast('הגיבוי לא הצליח. ' + errMsg(e), true);
    } finally {
      this.busy = false;
      btn.disabled = false;
      btn.textContent = label;
    }
  },
  html(teams, media) {
    const day = d => d ? new Date(d).toLocaleString('he-IL', { dateStyle: 'short', timeStyle: 'short' }) : '';
    const body = teams.map(t => {
      const name = id => { const p = t.people.find(x => x.id === id); return p ? p.name : '—'; };
      const tr = t.people.filter(p => p.role === 'trainee' && p.team === t.id);
      const st = t.people.filter(p => p.role === 'staff');
      const rows = tr.map(p => {
        const cs = t.cards.filter(c => c.to === p.id).sort((a, b) => (a.created || 0) - (b.created || 0));
        return `<section><h3>${esc(p.name)} <small>${cs.length} קלפים</small></h3>${cs.map(c => `<article${c.hidden ? ' class="hid"' : ''}>
          <div class="hd"><b>מאת ${esc(name(c.from))}</b><span>${esc(day(c.updated || c.created))}${c.hidden ? ' · מוסתר' : ''}</span></div>
          ${c.text ? `<p>${esc(c.text)}</p>` : ''}
          ${(c.photos || []).map(m => media[m] ? `<img src="${media[m]}" alt="">` : '<div class="miss">תמונה שלא ירדה</div>').join('')}
          ${c.audio ? (media[c.audio] ? `<audio controls src="${media[c.audio]}"></audio>` : '<div class="miss">הקלטה שלא ירדה</div>') : ''}
          ${c.reply ? `<div class="rep">תשובה: ${esc(c.reply)}</div>` : ''}</article>`).join('') || '<p class="miss">אין קלפים</p>'}</section>`;
      }).join('');
      return `<h2>${esc(t.name || t.title || '')}</h2>
        <p class="meta">${tr.length} חניכים${st.length ? ` · סגל: ${esc(st.map(p => p.name).join(', '))}` : ''}</p>${rows}`;
    }).join('');
    const raw = JSON.stringify({ v: 1, at: serverNow(), teams: teams.map(t => ({ id: t.id, name: t.name, title: t.title, phase: t.phase,
      people: t.people.map(p => ({ id: p.id, name: p.name, role: p.role, team: p.team, teams: p.teams })), cards: t.cards })) })
      .replace(/</g, '\\u003c');
    return `<!DOCTYPE html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>רגעים · גיבוי</title><style>
body{font:16px/1.6 system-ui,-apple-system,"Segoe UI",Arial,sans-serif;max-width:760px;margin:0 auto;padding:20px;color:#14213d;background:#f3f6fa}
h1{margin:0}h2{margin:36px 0 4px;padding-bottom:6px;border-bottom:2px solid #1c4e80}h3{margin:26px 0 8px}h3 small,.meta,.hd span{color:#667;font-weight:400;font-size:14px}
article{background:#fff;border-radius:12px;padding:14px 16px;margin:10px 0;box-shadow:0 1px 3px #0001}article.hid{opacity:.55}
.hd{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap}p{white-space:pre-wrap;margin:8px 0}
img{max-width:100%;border-radius:8px;margin:6px 0;display:block}audio{width:100%;margin:6px 0}.miss{color:#a33;font-size:14px}.rep{color:#456;font-size:14px;border-top:1px solid #eee;padding-top:6px}
</style></head><body><h1>רגעים · גיבוי</h1><p class="meta">נשמר ${esc(day(serverNow()))}. המכתבים לעצמי לא נכללים: אותם אף מנהל לא רואה.</p>
${body}<script type="application/json" id="data">${raw}</script></body></html>`;
  },
  async save(blob, name) {
    const file = new File([blob], name, { type: 'text/html' });
    if (navigator.maxTouchPoints > 0 && navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: name }); return; }
      catch (e) { if (e && e.name === 'AbortError') return false; }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
};

const pdfName = (title, name) => `${title} - ${name}.pdf`.replace(/[\\/:*?"<>|׳״]/g, '').replace(/\s+/g, ' ');

// ======================================================================
// Trainee and staff
// ======================================================================
// ---------- notifications ----------
const Push = {
  reg: null,
  ios: /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1),
  standalone: () => (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true,
  can: () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window,
  async init() {
    if (!('serviceWorker' in navigator) || !TOKEN || !API) return;
    try { this.reg = await navigator.serviceWorker.register('sw.js'); } catch (e) { return; }
    // What the service worker needs to ask the server what a push is about.
    try {
      const c = await caches.open('tbf-meta');
      await c.put('meta', new Response(JSON.stringify({ api: API, t: TOKEN, url: location.origin + location.pathname + '?u=' + encodeURIComponent(TOKEN) }), { headers: { 'Content-Type': 'application/json' } }));
    } catch (e) { /* the push still shows a general message */ }
  },
  async current() {
    const r = this.reg || await navigator.serviceWorker.ready;
    return r.pushManager.getSubscription();
  },
  async state() {
    if (!this.can()) return this.ios && !this.standalone() ? 'install' : 'unsupported';
    if (Notification.permission === 'denied') return 'denied';
    try { return (await this.current()) && Notification.permission === 'granted' ? 'on' : 'off'; } catch (e) { return 'off'; }
  },
  async enable() {
    const perm = await Notification.requestPermission();      // first, while the tap still counts
    if (perm !== 'granted') throw E(perm === 'denied' ? 'push_denied' : 'push_dismissed');
    const { key } = await api('push.key', { t: TOKEN });
    const reg = this.reg || await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      const raw = atob(key.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((key.length + 3) % 4)), k = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) k[i] = raw.charCodeAt(i);
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: k });
    }
    await api('push.sub', { t: TOKEN, sub: { endpoint: sub.endpoint }, site: location.origin + location.pathname });
  },
  async disable() {
    const sub = await this.current();
    if (!sub) return;
    await api('push.unsub', { t: TOKEN, endpoint: sub.endpoint }).catch(() => {});
    await sub.unsubscribe().catch(() => {});
  },
  async sheet() {
    const st = await this.state();
    const body = {
      install: `<p class="sub" style="margin:0">באייפון אפשר לקבל התראות רק מהאתר כשהוא שמור במסך הבית:</p>
        <ol class="steps-ol"><li>בספארי, לוחצים על כפתור השיתוף <b>(ריבוע עם חץ)</b>.</li><li>בוחרים <b>״הוספה למסך הבית״</b> ואז <b>״הוספה״</b>.</li><li>פותחים את <b>${esc(appName())}</b> מהאייקון החדש, ולוחצים שם שוב על 🔔.</li></ol>
        <p class="note" style="margin:12px 0 0">צריך iOS 16.4 ומעלה. הקישור האישי שלך נשמר באייקון.</p>`,
      unsupported: `<p class="sub" style="margin:0">הדפדפן הזה לא תומך בהתראות. אפשר לנסות בכרום או בספארי מעודכן.</p>`,
      denied: `<p class="sub" style="margin:0">ההתראות חסומות בטלפון הזה. כדי לאפשר: <b>הגדרות ← התראות ← ${esc(appName())}</b> (או הגדרות האתר בדפדפן), ואז לחזור לכאן.</p>`,
      off: `<p class="sub" style="margin:0">נודיע לך כשנפתח לך קלף חדש, כשהכתיבה נפתחת ונסגרת, וכשהמנהל שולח הודעה.</p>
        <div class="btns"><button class="btn" data-act="pushOn">🔔 הפעלת התראות</button></div>`,
      on: `<p class="okline" style="margin:0">✓ ההתראות פעילות בטלפון הזה.</p>
        <div class="btns"><button class="btn ghost" data-act="pushTest">שליחת התראת ניסיון</button></div>
        <div class="center"><button class="link" data-act="pushOff">כיבוי ההתראות</button></div>`
    }[st];
    openSheet(`<div class="grab"></div><div class="shd"><span style="min-width:64px"></span><b>התראות</b><button class="tbtn strong" data-act="closeSheet">סגירה</button></div>${body}`);
  },
  async act(btn, fn, okMsg) {
    btn.disabled = true;
    try { await fn(); if (okMsg) toast(okMsg); closeSheet(); T.load(); }
    catch (e) { toast(errMsg(e), true); btn.disabled = false; }
  }
};

const T = {
  d: null, tab: null, justOpened: null, timer: null, pending: false, lastJson: '', flipping: false,
  cacheKey: () => 'tbf_me_' + TOKEN.slice(0, 8),
  openKey: () => 'tbf_opened_' + TOKEN.slice(0, 8),

  async boot() {
    if (!API) return this.noServer();
    if (!TOKEN) return this.noLink();
    Push.init();
    const c = ls.json(this.cacheKey());
    if (c && c.me) { this.d = c; this.lastJson = JSON.stringify(c); this.render(); }
    await this.load(true);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this.load(); });
    setInterval(() => { if (!document.hidden) this.load(); }, 5 * 60000);
    setInterval(() => this.tick(), 1000);
  },

  // One request at a time: a refresh asked for while another is on its way shares it.
  load(first) {
    if (!this.inflight) this.inflight = this.fetchMe(first).finally(() => { this.inflight = null; });
    return this.inflight;
  },
  // At the reveal moment every phone wants the new card; a few seconds of random spread keeps
  // them from all reaching the server in the same second.
  refreshSoon() {
    if (this.refreshT) return;
    this.refreshT = setTimeout(() => { this.refreshT = null; this.load(); }, 1500 + Math.random() * 4500);
  },
  async fetchMe(first) {
    try {
      const r = await api('me', { t: TOKEN });
      banner('');
      this.mergeOpened(r);
      document.documentElement.dataset.loaded = '1';
      const js = JSON.stringify(r, (k, v) => (k === 'now' ? undefined : v));
      const changed = js !== this.lastJson;
      this.lastJson = js;
      this.d = r;
      ls.set(this.cacheKey(), JSON.stringify(r));
      if (changed || first) this.renderSoon();
      this.schedule();
    } catch (e) {
      if (e.code === 'unauthorized') { ls.del(this.cacheKey()); ls.del('tbf_u'); TOKEN = ''; return this.noLink(true); }
      if (this.d) banner('אין חיבור כרגע. מוצג המידע האחרון שנשמר בטלפון.');
      else main(`<div class="empty"><div class="big">📡</div><h2>אין חיבור</h2><p>${esc(errMsg(e))}</p><button class="btn ghost small" data-act="reload">נסו שוב</button></div>`);
    }
  },
  // A card opened on this phone stays open, even if the server hasn't heard yet
  // (no signal at that moment, or a refresh that raced the flip). Re-sent until it has.
  mergeOpened(r) {
    const loc = ls.json(this.openKey()) || {};
    let dirty = false;
    if (r.viewing) r.viewing.cards.forEach(c => {
      if (!loc[c.id]) return;
      if (c.opened) { delete loc[c.id]; dirty = true; return; }
      c.opened = loc[c.id];
      if (serverNow() - loc[c.id] > 20000) api('open', { t: TOKEN, id: c.id }).catch(() => {});
    });
    if (dirty) ls.set(this.openKey(), JSON.stringify(loc));
  },
  // Don't redraw under someone who is typing, or in the middle of a card flip.
  renderSoon() {
    if (this.flipping) { this.pending = true; return; }
    const a = document.activeElement;
    if (a && $('#app').contains(a) && /^(TEXTAREA|INPUT)$/.test(a.tagName)) {
      this.pending = true;
      a.addEventListener('blur', () => { if (this.pending) { this.pending = false; this.render(); } }, { once: true });
      return;
    }
    this.render();
  },
  schedule() {
    clearTimeout(this.timer);
    const nx = this.d && this.d.viewing && this.d.viewing.next;
    if (!nx) return;
    const ms = nx - serverNow();
    if (ms > 0 && ms < 2147483000) this.timer = setTimeout(() => this.refreshSoon(), ms);
  },
  tick() {
    $$('[data-cd]').forEach(el => {
      const left = Number(el.dataset.cd) - serverNow();
      el.textContent = countdown(left);
      if (left <= 0 && !el.dataset.fired) { el.dataset.fired = 1; this.refreshSoon(); }
    });
  },

  noServer() {
    setHeader('', '');
    setTabs(null);
    main(`<div class="empty"><div class="big">🛠️</div><h2>עוד רגע מתחילים</h2><p>האתר עוד לא מחובר לשרת.</p></div>`);
  },
  noLink(bad) {
    setHeader('', '');
    setTabs(null);
    main(`<section class="glass center" style="margin-top:18px;padding:28px 20px">
      <div style="width:92px;height:128px;margin:0 auto 18px;position:relative">${miniBack()}</div>
      <h2 style="margin:0 0 8px;font:700 22px/1.3 var(--h)">${bad ? 'הקישור לא עובד' : 'צריך את הקישור האישי שלך'}</h2>
      <p class="sub" style="margin:0">${bad ? 'אולי הוחלף בקישור חדש. בקשו מהמנהל את הקישור העדכני.' : 'כל אחד מקבל מהמנהל קישור משלו. פותחים אותו פעם אחת, ומאז האתר זוכר אותך בטלפון הזה.'}</p>
    </section>`);
  },

  tabs() {
    const d = this.d, tr = d.me.role === 'trainee';
    if (d.phase === 'writing') return tr ? [['write', 'כתיבה', I.pen], ['letter', 'מכתב לעצמי', I.letter]] : [['write', 'כתיבה', I.pen]];
    // While the cards open, what one wrote stays sealed for the writer too.
    if (d.phase === 'viewing') return tr ? [['today', 'היום', I.card], ['mine', 'הקלפים שלי', I.stack]] : [];
    return [];
  },

  render() {
    const d = this.d;
    if (!d) return;
    const staff = d.me.role === 'staff';
    const chip = d.phase === 'writing' ? '<span class="chip live"><span class="dot"></span>הכתיבה פתוחה</span>'
      : d.phase === 'viewing' ? '<span class="chip live"><span class="dot"></span>ימי הפתיחה</span>'
        : '<span class="chip"><span class="dot"></span>עוד לא התחלנו</span>';
    const bell = d.push ? `<button class="chip bell ${d.push.n ? 'on' : ''}" data-act="bell">🔔 ${d.push.n ? 'התראות פעילות' : 'הפעלת התראות'}</button>` : '';
    setHeader(`היי ${d.me.name}${d.team ? ` · ${d.team.name}` : ''}`, COURSE, chip + (staff ? '<span class="chip">סגל</span>' : '') + bell);
    const tabs = this.tabs();
    if (!tabs.some(t => t[0] === this.tab)) this.tab = tabs.length ? tabs[0][0] : null;
    const badges = {};
    if (d.viewing) { const n = d.viewing.cards.filter(c => !c.opened).length; if (n) badges.today = n; }
    if (d.phase === 'writing' && d.me.role === 'trainee' && !(d.letter && d.letter.text)) badges.letter = '!';
    setTabs(tabs, this.tab, badges);
    stopPlayers($('#app'));
    if (d.phase === 'setup') return main(this.vSetup(), 't:setup');
    if (!tabs.length) return main(this.vStaffDone(), 't:done');
    const v = { write: this.vWrite, letter: this.vLetter, today: this.vToday, mine: this.vMine, wrote: this.vWrote }[this.tab];
    main(v ? v.call(this) : '', 't:' + this.tab);
    hydrate($('#app'));
    this.tick();
    $$('textarea.auto', $('#app')).forEach(autosize);
  },

  vStaffDone() {
    return `<section class="glass center" style="margin-top:12px;padding:28px 20px">
      <div style="width:92px;height:128px;margin:0 auto 18px;position:relative">${miniBack()}</div>
      <h2 style="margin:0 0 8px;font:700 22px/1.3 var(--h)">הכתיבה נסגרה</h2>
      <p class="sub" style="margin:0">הקלפים שלך בדרך לחניכים 💙 הם נפתחים להם יום אחרי יום.</p>
    </section>`;
  },

  vSetup() {
    return `<section class="glass center" style="margin-top:12px;padding:28px 20px">
      <div style="width:92px;height:128px;margin:0 auto 18px;position:relative">${miniBack()}</div>
      <h2 style="margin:0 0 8px;font:700 22px/1.3 var(--h)">עוד לא התחלנו</h2>
      <p class="sub" style="margin:0">ברגע שהכתיבה תיפתח, תוכל לכתוב כאן קלף לכל אחד מהצוות: ברכה, זיכרון, תודה, סליחה, מה שיוצא מהלב.</p>
    </section>${homeTip()}`;
  },

  vWrite() {
    const d = this.d, all = d.people || [], W = new Map(d.written.map(c => [c.to, c]));
    const people = all.filter(p => p.open !== false);
    const done = people.filter(p => W.has(p.id)).length, total = people.length;
    const head = done === total && total ? 'כתבת לכולם! 💛' : done ? `כתבת ל־${done} מתוך ${total}` : 'אפשר להתחיל לכתוב';
    let h = `<section class="glass hero"><div class="ring" style="--p:${total ? done / total : 0}"><div><b>${done}</b><small>מתוך ${total}</small></div></div>
      <div><h2>${head}</h2><p class="sub">כל קלף נחתם ונפתח אצל החבר ביום אחר. אפשר לחזור ולערוך עד שהכתיבה נסגרת.</p></div></section>`;
    if (d.me.role === 'trainee' && !(d.letter && d.letter.text)) {
      h += `<button class="must" data-act="tab" data-tab="letter"><span class="em">✉️</span><span><b>עוד לא כתבת מכתב לעצמך</b><small>חובה לכל חניך. הוא נפתח רק לך, כקלף האחרון.</small></span><span class="chev">‹</span></button>`;
    }
    if (d.me.role === 'trainee') {
      h += `<div class="pill"><span class="em">💌</span><span>${d.sealed ? (d.sealed === 1 ? 'קלף אחד כבר מחכה לך, חתום' : `${d.sealed} קלפים כבר מחכים לך, חתומים`) : 'הקלפים שיכתבו לך יחכו כאן חתומים'}</span></div>`;
    }
    // An unsaved draft in this phone: newer than the saved card, and different from it.
    const dr = (id, w) => { const x = ls.json(Composer.dkey(id)); return !!(x && x.text && (!w || (x.at > (w.updated || 0) && x.text !== w.text))); };
    const btn = p => {
      const w = W.get(p.id);
      if (p.open === false) {
        return w ? `<button class="person done shut" disabled><span class="tick">✓</span>${av(p.id, p.name)}<span class="nm">${esc(p.name)}</span><span class="st">נכתב · נסגר</span></button>`
          : `<button class="person shut" disabled>${av(p.id, p.name)}<span class="nm">${esc(p.name)}</span><span class="st">הכתיבה נסגרה</span></button>`;
      }
      return `<button class="person ${w ? 'done' : ''}" data-act="compose" data-id="${p.id}">${w ? '<span class="tick">✓</span>' : ''}${av(p.id, p.name)}<span class="nm">${esc(p.name)}</span><span class="st">${dr(p.id, w) ? 'טיוטה ✎' : w ? 'נכתב' : 'עוד לא'}</span></button>`;
    };
    const teams = (d.teams || []).filter(t => all.some(p => p.team === t.id)).sort((x, y) => (y.phase === 'writing') - (x.phase === 'writing'));
    if (d.me.role === 'staff' && teams.length > 1) {
      h += teams.map(t => {
        const list = all.filter(p => p.team === t.id), n = list.filter(p => W.has(p.id)).length;
        return `<h3 class="sec">${esc(t.name)} <small>${t.phase === 'writing' ? `${n}/${list.length}` : 'הכתיבה נסגרה'}</small></h3><div class="people">${list.map(btn).join('')}</div>`;
      }).join('');
    } else {
      h += `<h3 class="sec">למי לכתוב</h3><div class="people">${all.map(btn).join('')}</div>`;
    }
    return h + homeTip();
  },

  vLetter() {
    const d = this.d, L = d.letter || { text: '' };
    const dr = ls.json('tbf_draft_L_' + d.me.id);
    const text = dr && dr.at > (L.updated || 0) && dr.text !== L.text ? dr.text : L.text;
    return `<section class="glass"><h2 style="margin:0 0 6px;font:700 20px/1.3 var(--h)">מכתב לעצמי ${L.text ? '<span class="ab gr">נכתב ✓</span>' : '<span class="ab rd">חובה</span>'}</h2>
      <p class="sub" style="margin:0">מה תרצה לזכור מהתקופה הזו? מה תרצה להגיד לעצמך? המכתב ננעל כשהכתיבה נסגרת, ונפתח רק לך, כקלף האחרון.</p></section>
      <div class="paper composer" style="margin-top:14px"><div class="to"><small>מכתב</small>לעצמי</div>
      <textarea id="ltext" class="auto" maxlength="8000" placeholder="היי, זה אני מהקורס…">${esc(text)}</textarea>
      <div class="from">${esc(d.me.name)}</div></div>
      <div class="btns"><button class="btn" data-act="saveLetter">${L.text ? 'שמירת השינויים' : 'שמירת המכתב'}</button></div>
      <p class="note">המכתב לא מוצג לאף אחד אחר באתר, גם לא במסך הניהול.${L.updated ? ` נשמר ${esc(ago(L.updated))}.` : ''}${text !== L.text ? ' יש שינויים שעוד לא נשמרו.' : ''}</p>`;
  },

  vToday() {
    const d = this.d, V = d.viewing;
    if (!V) return '';
    const unopened = V.cards.filter(c => !c.opened);
    let h = '';
    if (this.justOpened) {
      const c = V.cards.find(x => x.id === this.justOpened);
      if (c) {
        h += readerHTML(c);
        if (unopened.length) h += `<div class="btns" style="margin-top:16px"><button class="btn" data-act="nextSealed">${unopened.length === 1 ? 'יש עוד קלף שמחכה לך ✨' : `יש עוד ${unopened.length} קלפים שמחכים לך ✨`}</button></div>`;
        else h += this.statusBox(true);
        return h;
      }
      this.justOpened = null;
    }
    if (unopened.length) {
      const c = unopened[0], idx = V.cards.indexOf(c) + 1;
      const kick = unopened.length > 1 ? `${unopened.length} קלפים מחכים לך` : c.letter ? 'הקלף האחרון שלך' : 'קלף חדש מחכה לך';
      const sub = c.letter ? 'מכתב שכתבת לעצמך' : `קלף ${idx} מתוך ${V.total}`;
      const front = c.letter
        ? `<small>מכתב</small><b>ממך, אליך</b>`
        : `${av(c.from, c.fromName, 'l')}<small>מאת</small><b>${esc(c.fromName)}</b>`;
      return `<div class="stage"><div class="kicker">${kick}<small>${sub}</small></div>
        <button class="flip" data-act="flip" data-id="${esc(c.id)}" aria-label="פתיחת הקלף"><div class="flip-in">
          <div class="face back">${backInner(d.title, 'לחיצה לפתיחה')}</div>
          <div class="face front paper frontface">${front}<div class="orn">✦</div></div>
        </div></button></div>`;
    }
    return this.statusBox(false);
  },

  // Below an opened card, or alone: what comes next.
  statusBox(after) {
    const V = this.d.viewing;
    if (!V.total) return `<div class="empty"><div class="big">💌</div><h2>אין כאן קלפים</h2><p>לא נכתבו לך קלפים הפעם.</p></div>`;
    if (!V.remaining) {
      return `<section class="glass celebrate" style="margin-top:${after ? 16 : 6}px"><div class="big">💛</div><h2>פתחת את כל ${V.total} הקלפים</h2>
        <p class="sub">אפשר לשמור את כולם בקובץ PDF אחד, בטלפון או בכל מקום אחר.</p>${PdfUI.html('me')}</section>`;
    }
    const opened = V.cards.length;
    const next = V.next
      ? `<h2>הקלף הבא ייפתח ${esc(when(V.next))}</h2>${V.next - serverNow() < 864e5 ? `<div class="count" data-cd="${V.next}">${countdown(V.next - serverNow())}</div>` : ''}`
      : `<h2>הקלף הבא ייפתח בקרוב</h2>`;
    let h = `<section class="glass waiting" style="margin-top:${after ? 16 : 6}px">
      <div class="mini-card">${miniBack()}</div>
      ${!opened ? `<p style="margin:0 0 10px;color:var(--ink2);font-weight:600">הכתיבה נסגרה, ו־${V.total}&nbsp;קלפים חתומים מחכים לך</p>` : ''}
      ${next}<p>${V.remaining === 1 ? 'עוד קלף אחד בדרך אליך' : `עוד ${V.remaining}&nbsp;קלפים בדרך אליך`}</p></section>`;
    if (!after && opened) {
      const last = V.cards[V.cards.length - 1];
      h += `<h3 class="sec">הקלף האחרון שפתחת</h3>` + miniHTML(last);
    }
    return h;
  },

  vMine() {
    const V = this.d.viewing;
    if (!V) return '';
    const opened = V.cards.filter(c => c.opened).length;
    let h = `<section class="glass hero"><div class="ring" style="--p:${V.total ? opened / V.total : 0}"><div><b>${opened}</b><small>מתוך ${V.total}</small></div></div>
      <div><h2>${opened === V.total && V.total ? 'כל הקלפים נפתחו' : opened ? `פתחת ${opened} קלפים` : 'עוד לא פתחת קלפים'}</h2><p class="sub">${V.remaining ? `עוד ${V.remaining} חתומים${V.next ? `, הבא ${esc(when(V.next))}` : ''}.` : 'כולם כאן, לקרוא שוב מתי שרוצים.'}</p></div></section>`;
    h += `<div class="deck" style="margin-top:14px">`;
    h += V.cards.map(c => c.opened ? miniHTML(c, true) : `<button class="mini sealed" data-act="tab" data-tab="today" aria-label="קלף שמחכה לפתיחה">${miniBack()}<span class="new">חדש</span></button>`).join('');
    for (let i = 0; i < V.remaining; i++) h += `<div class="mini sealed" aria-hidden="true">${miniBack()}</div>`;
    h += `</div>`;
    const finished = !V.remaining && V.total && V.cards.every(c => c.opened);
    h += `<section class="glass" style="margin-top:18px"><b style="font:700 17px var(--h)">כל הקלפים בקובץ אחד</b>
      <p class="sub" style="margin:4px 0 0">${finished ? 'קובץ PDF מעוצב עם כל הקלפים והתמונות, לשמירה בטלפון.' : 'אחרי הקלף האחרון אפשר יהיה לשמור את כל הקלפים בקובץ PDF.'}</p>${finished ? PdfUI.html('me') : ''}</section>`;
    return h;
  },

  vWrote() {
    const d = this.d, list = d.written.slice().sort((a, b) => (d.names[a.to] || '').localeCompare(d.names[b.to] || '', 'he'));
    if (!list.length) return `<div class="empty"><div class="big">✉️</div><h2>לא כתבת קלפים</h2><p>${d.phase === 'viewing' ? 'שלב הכתיבה נסגר.' : ''}</p></div>`;
    const all = (d.people || []).length;
    return `<section class="glass hero"><div class="ring" style="--p:${all ? Math.min(1, list.length / all) : 1}"><div><b>${list.length}</b><small>${all ? `מתוך ${all}` : 'קלפים'}</small></div></div>
      <div><h2>כתבת ${list.length === 1 ? 'קלף אחד' : `${list.length} קלפים`}</h2><p class="sub">${d.phase === 'writing' ? 'אפשר לקרוא ולערוך אותם עד שהכתיבה נסגרת.' : 'הכתיבה נסגרה. כאן אפשר לקרוא מה כתבת.'}</p></div></section>
      <h3 class="sec">הקלפים שכתבת</h3><div class="list">${list.map(c => `<button class="item" data-act="readMine" data-id="${esc(c.id)}">${av(c.to, d.names[c.to] || '', 's')}
        <span class="tx"><b>ל${esc(d.names[c.to] || '')}</b><span>${esc(snip(c.text) || (c.photos.length ? 'תמונה' : c.audio ? 'הקלטה' : ''))}</span></span><span class="chev">‹</span></button>`).join('')}</div>`;
  },

  // ----- actions -----
  async flip(btn) {
    if (btn.classList.contains('open') || this.flipping) return;
    const id = btn.dataset.id, c = this.d.viewing.cards.find(x => x.id === id);
    if (!c) return;
    this.flipping = true;
    btn.classList.add('open');
    (c.photos || []).forEach(m => Media.url(m).catch(() => {}));
    if (c.audio) Media.url(c.audio).catch(() => {});
    c.opened = serverNow();
    const loc = ls.json(this.openKey()) || {};
    loc[id] = c.opened;
    ls.set(this.openKey(), JSON.stringify(loc));
    ls.set(this.cacheKey(), JSON.stringify(this.d));
    api('open', { t: TOKEN, id }).catch(() => {});
    await sleep(matchMedia('(prefers-reduced-motion: reduce)').matches ? 200 : 1600);
    this.flipping = false;
    this.pending = false;
    this.justOpened = id;
    this.render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    const V = this.d.viewing, cur = V && V.cards.find(x => x.id === id);
    if (cur && (cur.letter || !V.remaining && V.cards.every(x => x.opened))) confetti();
  },

  async saveLetter(btn) {
    const ta = $('#ltext');
    if (!ta) return;
    btn.disabled = true;
    try {
      const r = await api('letter', { t: TOKEN, text: ta.value });
      this.d.letter = r.letter;
      ls.del('tbf_draft_L_' + this.d.me.id);
      ls.set(this.cacheKey(), JSON.stringify(this.d));
      toast(r.letter.text ? 'המכתב נשמר ✓' : 'המכתב נמחק');
      ta.blur();
      this.render();
    } catch (e) { toast(errMsg(e), true); btn.disabled = false; }
  },
  readMine(id) {
    const d = this.d, c = d.written.find(x => x.id === id);
    if (!c) return;
    const sh = openSheet(`<div class="grab"></div><div class="shd"><span style="min-width:64px"></span><b>הקלף שכתבת</b><button class="tbtn strong" data-act="closeSheet">סגירה</button></div>
      <article class="paper reader"><div class="hd">${av(c.to, d.names[c.to])}<div class="who"><small>אל</small><b>${esc(d.names[c.to] || '')}</b></div><time>${esc(dateShort(c.updated))}</time></div>
      <div class="orn">✦</div><div class="body">${esc(c.text)}</div>${photosHTML(c.photos)}${c.audio ? playerHTML(c.audio, c.audioDur) : ''}
      </article>`);
    hydrate(sh);
  },
  readCard(id) {
    const c = this.d.viewing.cards.find(x => x.id === id);
    if (!c) return;
    const sh = openSheet(`<div class="grab"></div><div class="shd"><span style="min-width:64px"></span><b>${c.letter ? 'מכתב לעצמי' : 'קלף מ' + esc(c.fromName)}</b><button class="tbtn strong" data-act="closeSheet">סגירה</button></div>${readerHTML(c)}`);
    hydrate(sh);
  },
  async pdf(btn) {
    const d = this.d, V = d.viewing;
    await PdfUI.make(btn, async progress => {
      const cards = V.cards.filter(c => !c.letter).map(c => ({ from: c.fromName, staff: c.fromRole === 'staff', text: c.text, photos: c.photos || [], at: c.at }));
      const L = V.cards.find(c => c.letter);
      const blob = await Pdf.build({
        title: COURSE, name: d.me.name, cards, letter: L ? { text: L.text, at: L.at } : null,
        team: d.team, range: COURSE_DATES, quote: COURSE_QUOTE, image: id => Media.blob(id), progress
      });
      return { blob, name: pdfName(COURSE, d.me.name) };
    });
  }
};

function readerHTML(c) {
  if (c.letter) {
    return `<article class="paper reader"><div class="hd"><div class="who"><small>מכתב</small><b>ממך, לעצמך</b></div><time>${c.at ? esc(dateShort(c.at)) : ''}</time></div><div class="orn">✦</div><div class="body">${esc(c.text)}</div></article>`;
  }
  return `<article class="paper reader" data-card="${esc(c.id)}">
    <div class="hd">${av(c.from, c.fromName)}<div class="who"><small>מאת</small><b>${esc(c.fromName)}${c.fromRole === 'staff' ? '<span class="tag">סגל</span>' : ''}</b></div><time>${c.at ? esc(dateShort(c.at)) : ''}</time></div>
    <div class="orn">✦</div>
    <div class="body">${esc(c.text || '')}</div>
    ${photosHTML(c.photos)}
    ${c.audio ? playerHTML(c.audio, c.audioDur) : ''}
  </article>`;
}

function miniHTML(c, inDeck) {
  if (c.letter) return `<button class="mini paper" data-act="readCard" data-id="L"><span class="from"><small>מכתב</small>לעצמי</span><span class="snip">${esc(snip(c.text, 120))}</span></button>`;
  const ic = [(c.photos || []).length ? I.camera : '', c.audio ? I.mic : ''].join('');
  return `<button class="mini paper" data-act="readCard" data-id="${esc(c.id)}" ${inDeck ? '' : 'style="width:100%"'}><span class="from"><small>מאת</small>${esc(c.fromName)}</span><span class="snip">${esc(snip(c.text, 120))}</span>${ic ? `<span class="ic">${ic}</span>` : ''}</button>`;
}

function homeTip() {
  const standalone = window.navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  if (standalone || ls.get('tbf_tip')) return '';
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
  return `<p class="note" style="margin-top:22px">טיפ: ${ios ? 'בספארי, ״שיתוף״ ← ״הוספה למסך הבית״' : 'בתפריט הדפדפן, ״הוספה למסך הבית״'}, וכל הקלפים יהיו במרחק לחיצה. <button class="link" data-act="tipOff">הבנתי</button></p>`;
}

function autosize(ta) {
  const fit = () => { ta.style.height = 'auto'; ta.style.height = Math.max(ta.scrollHeight, 160) + 'px'; };
  fit();
  ta.addEventListener('input', fit);
}

// ======================================================================
// Writing a card
// ======================================================================
const Composer = {
  st: null, rec: null, stream: null, chunks: [], recT0: 0, recTick: null,
  // Drafts are kept per writer: one phone may have opened more than one personal link.
  dkey: toId => `tbf_draft_${T.d.me.id}_${toId}`,
  open(toId) {
    const d = T.d, p = d.people.find(x => x.id === toId);
    if (!p) return;
    const c = d.written.find(x => x.to === toId);
    const dkey = this.dkey(toId);
    const dr = ls.json(dkey);
    let text = c ? c.text : '', restored = false;
    if (dr && dr.text && (!c || dr.at > (c.updated || 0)) && dr.text !== text) { text = dr.text; restored = true; }
    this.st = {
      to: toId, name: p.name, card: c || null, dirty: restored, busy: false, recording: false,
      photos: (c ? c.photos : []).map(id => ({ id, status: 'ok' })),
      audio: c && c.audio ? { id: c.audio, dur: c.audioDur, status: 'ok' } : null
    };
    const sh = openSheet(`<div class="grab"></div>
      <div class="shd"><button class="tbtn" data-act="cClose">ביטול</button><b>קלף ל${esc(p.name)}</b><button class="tbtn strong" data-act="cSave" id="cSaveBtn">שמירה</button></div>
      <div class="paper composer"><div class="to"><small>אל</small>${esc(p.name)}</div>
        <textarea id="ctext" maxlength="8000" placeholder="ברכה, זיכרון, תודה, סליחה… מה שיוצא מהלב">${esc(text)}</textarea>
        <div class="row"><span class="cnt" id="ccnt"></span><span class="grow"></span><span class="from">מאת ${esc(d.me.name)}</span></div></div>
      ${restored ? '<p class="note">שוחזרה טיוטה שלא נשמרה.</p>' : ''}
      <div class="att" id="catt"></div>
      <p class="note">הקלף לא אנונימי: ${esc(p.name)} יראה שאתה כתבת אותו. הוא ייפתח אצלו באחד מימי הפתיחה, בסדר אקראי. אפשר לחזור ולערוך עד שהכתיבה נסגרת.</p>
      ${c ? '<button class="btn ghost danger" data-act="cDelete" style="margin-top:4px">מחיקת הקלף</button>' : ''}`,
    { full: true, beforeClose: () => this.canClose(), onClose: () => this.cleanup() });
    const ta = $('#ctext', sh);
    autosize(ta);
    const cnt = () => { const n = ta.value.length; $('#ccnt', sh).textContent = n > 6000 ? `${n}/8000` : ''; };
    ta.addEventListener('input', () => {
      this.st.dirty = true;
      cnt();
      clearTimeout(this.dt);
      this.dt = setTimeout(() => ls.set(dkey, JSON.stringify({ text: ta.value, at: serverNow() })), 400);
    });
    cnt();
    this.renderAtt();
    if (!c && !restored) setTimeout(() => ta.focus(), 340);
  },
  canClose() {
    if (!this.st) return true;
    if (this.st.recording) this.recStop(true);
    const up = this.st.photos.some(p => p.status === 'up') || (this.st.audio && this.st.audio.status === 'up');
    if ((this.st.dirty || up) && !confirm('לצאת בלי לשמור? הטקסט נשמר כטיוטה בטלפון.')) return false;
    return true;
  },
  cleanup() { this.recStop(true); this.st = null; if (T.d && T.tab === 'write') T.render(); },
  renderAtt() {
    const box = $('#catt');
    if (!box || !this.st) return;
    const st = this.st;
    let h = `<div class="thumbs">${st.photos.map((p, i) => `<div class="thumb ${p.status === 'err' ? 'err' : ''}">
        <img ${p.url ? `src="${esc(p.url)}"` : p.id ? `data-mid="${esc(p.id)}"` : ''} alt="">
        ${p.status === 'up' ? '<div class="spin"><div class="spinner"></div></div>' : ''}
        <button class="x" data-act="cRmPhoto" data-i="${i}" aria-label="הסרת התמונה">✕</button></div>`).join('')}
      ${st.photos.length < 3 ? `<button class="add" data-act="cAddPhoto">${I.camera}<span>${st.photos.length ? 'עוד תמונה' : 'תמונה'}</span></button>` : ''}</div>`;
    if (st.recording) {
      h += `<div class="recbox"><button class="recbtn on stop" data-act="cRecStop" aria-label="עצירת ההקלטה">${I.stop}</button><div class="tx"><b>מקליט…</b><span id="rectime">0:00 / 3:00</span></div></div>`;
    } else if (st.audio) {
      const a = st.audio;
      h += `<div class="recbox"><div class="player" style="margin:0;flex:1;background:none;padding:0" ${a.url ? '' : `data-mid="${esc(a.id)}"`} data-dur="${a.dur || ''}"><button class="pb" data-act="play" aria-label="השמעת ההקלטה" disabled>${I.play}</button><div class="bar"><i></i></div><span class="tm">${a.dur ? fmtDur(a.dur) : '—'}</span></div>
        ${a.status === 'up' ? '<div class="spinner"></div>' : a.status === 'err' ? '<span style="color:var(--red);font-size:13px">לא עלה</span>' : ''}
        <button class="iconbtn" data-act="cRmAudio" aria-label="מחיקת ההקלטה">${I.x}</button></div>`;
    }
    box.innerHTML = h;
    hydrate(box);
    const pl = $('.player', box);
    if (pl && st.audio && st.audio.url) preparePlayer(pl, () => st.audio.url);
  },
  async addPhotos(files) {
    const st = this.st;
    if (!st) return;
    const list = Array.from(files).slice(0, 3 - st.photos.length);
    for (const f of list) {
      const p = { status: 'up', url: URL.createObjectURL(f) };
      st.photos.push(p);
      st.dirty = true;
      this.renderAtt();
      (async () => {
        try {
          const blob = await compressImage(f);
          URL.revokeObjectURL(p.url);
          p.url = URL.createObjectURL(blob);
          this.renderAtt();
          const r = await api('up', { t: TOKEN, kind: 'photo', mime: 'image/jpeg', data: await b64(blob) }, { timeout: 120000 });
          p.id = r.id;
          p.status = 'ok';
          Media.put(r.id, blob);
        } catch (e) {
          p.status = 'err';
          toast(e.message === 'decode' ? 'לא הצלחתי לקרוא את התמונה' : errMsg(e), true);
        }
        this.renderAtt();
      })();
    }
  },
  async recStart() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
      return toast('אי אפשר להקליט בדפדפן הזה. אפשר לבחור קובץ שמע.', true);
    }
    try { this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
    catch (e) { return toast('אין גישה למיקרופון. צריך לאשר אותה בהגדרות הדפדפן.', true); }
    const mime = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/aac', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus']
      .find(m => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m)) || '';
    try { this.rec = new MediaRecorder(this.stream, mime ? { mimeType: mime, audioBitsPerSecond: 64000 } : undefined); }
    catch (e) { this.rec = new MediaRecorder(this.stream); }
    this.chunks = [];
    this.rec.ondataavailable = e => { if (e.data && e.data.size) this.chunks.push(e.data); };
    this.rec.onstop = () => this.recDone();
    this.rec.start(1000);
    this.recT0 = Date.now();
    this.st.recording = true;
    this.renderAtt();
    this.recTick = setInterval(() => {
      const s = (Date.now() - this.recT0) / 1000, el = $('#rectime');
      if (el) el.textContent = `${fmtDur(s)} / 3:00`;
      if (s >= 180) this.recStop();
    }, 250);
  },
  recStop(discard) {
    clearInterval(this.recTick);
    if (discard) this.discard = true;
    if (this.rec && this.rec.state !== 'inactive') { try { this.rec.stop(); } catch (e) { /* stopped */ } }
    if (this.stream) this.stream.getTracks().forEach(t => t.stop());
    this.stream = null;
  },
  recDone() {
    const dur = (Date.now() - this.recT0) / 1000, discard = this.discard;
    this.discard = false;
    if (!this.st) return;
    this.st.recording = false;
    const type = ((this.rec && this.rec.mimeType) || (this.chunks[0] && this.chunks[0].type) || 'audio/mp4').split(';')[0];
    const blob = new Blob(this.chunks, { type });
    this.rec = null;
    if (discard) return this.renderAtt();
    if (dur < 1 || blob.size < 300) { this.renderAtt(); return toast('ההקלטה קצרה מדי', true); }
    this.setAudio(blob, dur);
  },
  async pickAudio(file) {
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) return toast('הקובץ גדול מדי (עד 10MB)', true);
    const dur = await new Promise(res => {
      const a = new Audio();
      a.preload = 'metadata';
      a.onloadedmetadata = () => res(isFinite(a.duration) ? a.duration : 0);
      a.onerror = () => res(0);
      a.src = URL.createObjectURL(file);
    });
    this.setAudio(file, dur);
  },
  async setAudio(blob, dur) {
    const st = this.st;
    const a = { status: 'up', url: URL.createObjectURL(blob), dur: Math.round(dur * 10) / 10 };
    st.audio = a;
    st.dirty = true;
    this.renderAtt();
    try {
      const r = await api('up', { t: TOKEN, kind: 'audio', mime: blob.type || 'audio/mp4', data: await b64(blob) }, { timeout: 180000 });
      a.id = r.id;
      a.status = 'ok';
      Media.put(r.id, blob);
    } catch (e) { a.status = 'err'; toast(errMsg(e), true); }
    if (this.st && this.st.audio === a) this.renderAtt();
  },
  async save() {
    const st = this.st;
    if (!st || st.busy) return;
    if (st.recording) return toast('קודם עוצרים את ההקלטה');
    if (st.photos.some(p => p.status === 'up') || (st.audio && st.audio.status === 'up')) return toast('רגע, הקבצים עוד עולים…');
    const text = $('#ctext').value.trim();
    const photos = st.photos.filter(p => p.status === 'ok' && p.id).map(p => p.id);
    const audio = st.audio && st.audio.status === 'ok' ? st.audio.id : null;
    if (!text && !photos.length && !audio) return toast('הקלף ריק', true);
    st.busy = true;
    const b = $('#cSaveBtn');
    if (b) { b.disabled = true; b.textContent = 'שומר…'; }
    try {
      const r = await api('save', { t: TOKEN, to: st.to, text, photos, audio, audioDur: audio ? st.audio.dur : null });
      const W = T.d.written, i = W.findIndex(x => x.to === st.to);
      if (i >= 0) W[i] = r.card; else W.push(r.card);
      ls.del(this.dkey(st.to));
      ls.set(T.cacheKey(), JSON.stringify(T.d));
      st.dirty = false;
      const name = st.name;
      closeSheet(true);
      toast(`הקלף ל${name} נשמר ✓`);
      T.render();
    } catch (e) {
      toast(errMsg(e), true);
      if (b) { b.disabled = false; b.textContent = 'שמירה'; }
    } finally { if (this.st) this.st.busy = false; }
  },
  async del() {
    const st = this.st;
    if (!st || !confirm(`למחוק את הקלף ל${st.name}?`)) return;
    try {
      await api('del', { t: TOKEN, to: st.to });
      T.d.written = T.d.written.filter(x => x.to !== st.to);
      ls.del(this.dkey(st.to));
      ls.set(T.cacheKey(), JSON.stringify(T.d));
      st.dirty = false;
      closeSheet(true);
      toast('הקלף נמחק');
      T.render();
    } catch (e) { toast(errMsg(e), true); }
  }
};

// ======================================================================
// Admin
// ======================================================================
const DAYS = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];
const A = {
  d: null, tab: 'ov', sel: null, open: null, pw: ls.get('tbf_pw') || '', team: ls.get('tbf_team') || '',
  async boot() {
    setHeader('מסך ניהול', COURSE);
    if (!API) return W.start();
    ls.del('tbf_api_new');
    // The server code, ready to copy when it needs an update (copying must happen inside the tap).
    fetch('server/Code.gs', { cache: 'no-store' }).then(r => (r.ok ? r.text() : '')).then(t => { this.code = t; }).catch(() => {});
    await this.load();
    document.addEventListener('visibilitychange', () => { if (!document.hidden && this.d) this.load(true); });
    setInterval(() => this.tick(), 1000);
  },
  async load(quiet) {
    try { this.set(await api('adm', { pw: this.pw })); }
    catch (e) {
      if (e.code === 'no_admin') return this.claim();
      if (e.code === 'unauthorized') { const had = !!this.pw; this.pw = ''; ls.del('tbf_pw'); return this.login(had ? 'הסיסמה שגויה' : ''); }
      if (quiet && this.d) return banner('אין חיבור כרגע.');
      main(`<div class="empty"><div class="big">📡</div><h2>אין חיבור</h2><p>${esc(errMsg(e))}</p><button class="btn ghost small" data-act="reload">נסו שוב</button></div>`);
    }
  },
  // An answer from the server: it also says which team is on screen.
  adopt(r) {
    this.d = r;
    if (r.scope && r.scope.team) { this.team = r.scope.team; ls.set('tbf_team', this.team); }
  },
  set(r) {
    this.adopt(r);
    banner('');
    const a = document.activeElement;
    if (a && $('#app').contains(a) && /^(TEXTAREA|INPUT)$/.test(a.tagName)) {
      if (!this.pending) { this.pending = true; a.addEventListener('blur', () => { this.pending = false; this.render(); }, { once: true }); }
      return;
    }
    this.render();
  },
  async act(a, body, okMsg) {
    try {
      const r = await api(a, Object.assign({ pw: this.pw }, body));
      this.adopt(r);
      this.render();
      if (okMsg) toast(okMsg);
      return true;
    } catch (e) { toast(errMsg(e), true); return false; }
  },
  tick() {
    $$('[data-cd]').forEach(el => { el.textContent = countdown(Number(el.dataset.cd) - serverNow()); });
  },
  login(msg) {
    setTabs(null);
    main(`<section class="glass" style="margin-top:14px"><h2 style="margin:0 0 4px;font:700 21px var(--h)">כניסת מנהל</h2>
      <p class="sub" style="margin:0">הסיסמה נשמרת רק בטלפון הזה.</p>
      <label class="field"><span>סיסמה</span><input class="input" type="password" id="apw" autocomplete="current-password" enterkeyhint="go"></label>
      <div class="err" id="aerr">${esc(msg || '')}</div><button class="btn" data-act="aLogin" style="margin-top:8px">כניסה</button></section>`);
    setTimeout(() => $('#apw') && $('#apw').focus(), 100);
  },
  claim() {
    setTabs(null);
    main(`<section class="glass" style="margin-top:14px"><h2 style="margin:0 0 4px;font:700 21px var(--h)">הגדרת סיסמת מנהל</h2>
      <p class="sub" style="margin:0">פעם ראשונה כאן. בוחרים סיסמה למסך הניהול; היא תישמר בטלפון הזה.</p>
      <label class="field"><span>סיסמה</span><input class="input" type="password" id="apw" autocomplete="new-password"></label>
      <label class="field"><span>שוב, לאימות</span><input class="input" type="password" id="apw2" autocomplete="new-password"></label>
      <div class="err" id="aerr"></div><button class="btn" data-act="aClaim" style="margin-top:8px">שמירה וכניסה</button></section>`);
  },

  // helpers
  sup() { return !this.d.scope || !!this.d.scope.sup; },
  teamOf(pid) { const p = this.d.people.find(x => x.id === pid), id = (p && p.team) || this.tid() || 'b'; return { id, name: this.teamName(id) }; },
  tid() { return this.d.scope ? this.d.scope.team : null; },
  teams() { return this.d.teams || []; },
  teamName(id) { const t = this.teams().find(x => x.id === id); return t ? t.name : ''; },
  // The owner also gets every staff member, to give them teams; the screen shows this team's people.
  inTeam(p) { const t = this.tid(); return !t || (p.role === 'staff' ? (p.teams || []).includes(t) : p.team === t); },
  members() { return this.d.people.filter(p => this.inTeam(p)); },
  trainees() { return this.members().filter(p => p.role === 'trainee' && !p.removed); },
  staff() { return this.members().filter(p => p.role === 'staff' && !p.removed); },
  name(id) { const p = this.d.people.find(x => x.id === id); return p ? p.name : (this.d.names && this.d.names[id]) || ''; },
  link(p) { return location.origin + location.pathname.replace(/index\.html$/, '') + '?u=' + encodeURIComponent(p.token); },
  wrote(id) { return this.d.cards.filter(c => c.from === id); },
  got(id) { return this.d.cards.filter(c => c.to === id && !c.hidden); },

  render() {
    const d = this.d;
    if (!d) return;
    const ph = { setup: 'הכנה', writing: 'הכתיבה פתוחה', viewing: 'ימי הפתיחה' }[d.phase];
    const tn = this.teamName(this.tid());
    setHeader(tn && (this.teams().length > 1 || !this.sup()) ? `מסך ניהול · ${tn}` : 'מסך ניהול', COURSE, `<span class="chip ${d.phase === 'setup' ? '' : 'live'}"><span class="dot"></span>${ph}</span>${this.sup() ? '' : '<span class="chip">מפקד צוות</span>'}`);
    setTabs([['ov', 'סקירה', I.grid], ['people', 'אנשים', I.people], ['cards', 'קלפים', I.stack], ['sched', 'תזמון', I.clock]], this.tab);
    stopPlayers($('#app'));
    const sw = this.sup() && this.teams().length > 1
      ? `<div class="scrollx teambar">${this.teams().map(t => `<button class="namechip ${t.id === this.tid() ? 'on' : ''}" data-act="aTeam" data-id="${esc(t.id)}">${esc(t.name)} <i>${t.n}</i></button>`).join('')}</div>` : '';
    main(sw + { ov: () => this.vOverview(), people: () => this.vPeople(), cards: () => this.vCards(), sched: () => this.vSched() }[this.tab](), 'a:' + this.tid() + ':' + this.tab);
    hydrate($('#app'), true);
    this.tick();
  },

  vOverview() {
    const d = this.d, tr = this.trainees(), st = this.staff(), R = d.reveal;
    const steps = ['setup', 'writing', 'viewing'], cur = steps.indexOf(d.phase);
    let h = `<section class="glass"><div class="steps">${['הכנה', 'כתיבה', 'פתיחה'].map((l, i) => `<div class="${i === cur ? 'on' : i < cur ? 'past' : ''}">${i + 1}. ${l}</div>`).join('')}</div>`;
    if (d.phase === 'setup') {
      h += `<p class="sub" style="margin:0 0 4px">שולחים לכל אחד את הקישור האישי שלו (בלשונית ״אנשים״). כשמוכנים, פותחים את הכתיבה.</p>
        <div class="btns"><button class="btn" data-act="aPhase" data-p="writing">פתיחת הכתיבה</button></div>`;
    } else if (d.phase === 'writing') {
      h += `<p class="sub" style="margin:0 0 4px">${d.cards.length} קלפים נכתבו עד עכשיו. כשכולם סיימו, סוגרים את הכתיבה: הקלפים מתערבבים ונפתחים יום אחרי יום, לפי התזמון.</p>
        <div class="btns"><button class="btn" data-act="aPhase" data-p="viewing">סגירת הכתיבה והתחלת הפתיחה</button></div>
        <div class="center"><button class="link" data-act="aPhase" data-p="setup">חזרה להכנה</button></div>`;
    } else {
      h += `<p class="sub" style="margin:0 0 4px">נפתחו ${R.count} מתוך ${R.N} סבבים. ${R.count >= R.N && R.N ? 'כל הקלפים נפתחו 🎉' : R.next ? `הקלף הבא ${esc(when(R.next))}.` : 'הפתיחה האוטומטית מושהית.'}</p>
        ${R.N ? `<div class="bar2"><i style="width:${(R.count / R.N) * 100}%"></i></div>` : ''}
        ${R.count < R.N ? `<div class="btns"><button class="btn ghost" data-act="aOpenNow">פתיחת קלף עכשיו לכולם</button></div>` : ''}
        ${R.count === 0 ? `<div class="center"><button class="link" data-act="aPhase" data-p="writing">חזרה לכתיבה</button></div>` : ''}`;
    }
    h += `</section>`;

    const writers = tr.concat(st), active = writers.filter(p => this.wrote(p.id).length).length;
    const letters = tr.filter(p => d.letters[p.id]).length;
    h += `<div class="tiles" style="margin-top:12px">
      <div class="tile"><b>${d.cards.length}</b><span>קלפים</span></div>
      <div class="tile"><b>${active}<small style="font-size:14px;color:var(--mute)">/${writers.length}</small></b><span>כותבים</span></div>
      <div class="tile"><b>${letters}<small style="font-size:14px;color:var(--mute)">/${tr.length}</small></b><span>מכתבים לעצמם</span></div></div>`;
    if (d.phase === 'writing') {
      const noL = tr.filter(p => !d.letters[p.id]);
      if (noL.length) {
        const canR = (d.caps || []).includes('remind') && d.push;
        h += `<h3 class="sec">מכתב לעצמי <small>${tr.length - noL.length}/${tr.length} כתבו</small></h3><section class="glass">
          <div class="miss" style="margin-top:0"><b>עוד לא כתבו:</b> ${noL.map(p => esc(p.name)).join(', ')}</div>
          ${canR ? `<div class="btns"><button class="btn ghost" data-act="aRemindLetter">🔔 תזכורת רק להם</button></div>` : `<p class="note" style="margin-bottom:0">תזכורת אישית רק להם תהיה זמינה אחרי עדכון הסקריפט.</p>`}</section>`;
      }
    }
    h += this.vPush();

    h += `<h3 class="sec">חניכים <small>כתב · קיבל</small></h3><div class="list">`;
    tr.forEach(p => {
      const w = this.wrote(p.id), g = this.got(p.id), others = tr.filter(x => x.id !== p.id);
      const open = this.open === p.id;
      const missing = others.filter(o => !w.some(c => c.to === o.id));
      h += `<button class="item" data-act="aToggle" data-id="${p.id}">${av(p.id, p.name, 's')}<span class="tx"><b>${esc(p.name)} ${d.letters[p.id] ? `<i class="lt" title="כתב מכתב לעצמו" aria-label="כתב מכתב לעצמו">${I.letter}</i>` : ''}</b>
        <span>כתב ${w.length}/${others.length} · קיבל ${g.length}${d.reveal.per[p.id] && d.phase === 'viewing' ? ` · נפתחו ${d.reveal.per[p.id].open}/${d.reveal.per[p.id].total}` : ''}</span></span><span class="chev">${open ? '⌄' : '‹'}</span></button>`;
      if (open) {
        h += `<div style="padding:4px 16px 14px;background:rgba(255,255,255,.035);border-bottom:1px solid var(--hair)">
          <div class="miss">${missing.length ? `<b>עוד לא כתב ל:</b> ${missing.map(o => esc(o.name)).join(', ')}` : '<b>כתב לכולם ✓</b>'}</div>
          <div class="btns" style="margin-top:10px"><button class="mini-btn" data-act="aSeeCards" data-id="${p.id}">${I.stack} הקלפים שקיבל</button><button class="mini-btn wa" data-act="aWa" data-id="${p.id}">${I.wa} הקישור שלו</button></div></div>`;
      }
    });
    h += `</div>`;
    if (st.length) {
      h += `<h3 class="sec">סגל</h3><div class="list">${st.map(p => `<div class="item">${av(p.id, p.name, 's')}<span class="tx"><b>${esc(p.name)}</b><span>כתב ${this.wrote(p.id).length} קלפים</span></span></div>`).join('')}</div>`;
    }

    if (d.scope && this.sup()) h += this.vTeams();
    const many = this.teams().length > 1 || !this.sup();
    h += `<h3 class="sec">הגדרות${many ? ` <small>${esc(this.teamName(this.tid()))}</small>` : ''}</h3><section class="glass">
      <label class="field" style="margin-top:0"><span>${!d.scope ? 'סיסמת מנהל חדשה' : this.sup() ? 'סיסמת המנהל הראשי, חדשה' : 'סיסמת הניהול של הצוות, חדשה'}</span><input class="input" type="password" id="sPw" autocomplete="new-password"></label>
      <div class="btns"><button class="btn ghost small" data-act="aPw">החלפת הסיסמה</button></div>
      <div class="kv" style="margin-top:10px"><span>${this.sup() && this.teams().length > 1 ? 'גיבוי של כל הצוותים' : 'גיבוי של כל הקלפים והתמונות'}</span><b><button class="link" data-act="aBackup" style="padding:0">⬇️ הורדה</button></b></div>
      ${d.folderUrl ? `<div class="kv"><span>כל הנתונים והקבצים</span><b><a href="${esc(d.folderUrl)}" target="_blank" rel="noopener">התיקייה בדרייב ↗</a></b></div>` : ''}
      ${this.sup() ? `<div class="kv"><span>קוד השרת, לעדכון ב-Apps Script</span><b><button class="link" data-act="aCopyCode" style="padding:0">העתקה</button></b></div>` : ''}
      <div class="kv"><span>מסך הניהול בטלפון הזה</span><b><button class="link" data-act="aLogout" style="padding:0">יציאה</button></b></div>
      </section>`;
    return h;
  },

  vTeams() {
    const ph = { setup: 'הכנה', writing: 'כתיבה', viewing: 'פתיחה' };
    return `<h3 class="sec">צוותים</h3><section class="glass" style="padding-top:6px;padding-bottom:10px">
      ${this.teams().map(t => `<button class="kv kvbtn" data-act="aTeamSheet" data-id="${esc(t.id)}"><span><b>${esc(t.name)}</b> · ${t.n} חניכים · ${ph[t.phase]}</span><b>${t.pw ? 'יש מפקד עם סיסמה' : 'רק אתה מנהל'} ‹</b></button>`).join('')}
      <label class="field"><span>צוות חדש</span><input class="input" id="tNew" maxlength="40" placeholder="למשל: צוות א׳"></label>
      <div class="btns"><button class="btn ghost small" data-act="aTeamAdd">הוספת צוות</button></div>
      <p class="note" style="margin-bottom:0">לכל צוות שלבים ותזמון משלו, וחניכים רואים רק את הצוות שלהם. לכל מפקד צוות אפשר לתת סיסמה משלו: הוא נכנס באותו קישור ניהול, ורואה ומנהל רק את הצוות שלו.</p></section>`;
  },
  teamSheet(id) {
    const t = this.teams().find(x => x.id === id);
    if (!t) return;
    const url = location.origin + location.pathname.replace(/index\.html$/, '') + '#admin';
    openSheet(`<div class="grab"></div><div class="shd"><span style="min-width:64px"></span><b>${esc(t.name)}</b><button class="tbtn strong" data-act="closeSheet">סגירה</button></div>
      <label class="field" style="margin-top:0"><span>שם הצוות</span><input class="input" id="tName" maxlength="40" value="${esc(t.name)}"></label>
      <div class="btns"><button class="btn ghost small" data-act="aTeamName" data-id="${esc(t.id)}">שמירת השם</button></div>
      <label class="field"><span>${t.pw ? 'סיסמה חדשה למפקד הצוות' : 'סיסמה למפקד הצוות (לא חובה)'}</span><input class="input" id="tPw" autocomplete="off" placeholder="לפחות 4 תווים, שונה משלך"></label>
      <div class="btns"><button class="btn ghost small" data-act="aTeamPw" data-id="${esc(t.id)}">שמירת הסיסמה</button>${t.pw ? `<button class="btn ghost small danger" data-act="aTeamPwOff" data-id="${esc(t.id)}">ביטול הסיסמה</button>` : ''}</div>
      <div class="kv" style="margin-top:14px"><span>קישור הניהול למפקד</span><b><button class="link" data-act="aCopyText" data-text="${esc(url)}" style="padding:0">העתקה</button></b></div>
      <p class="note">רק אם מישהו אחר מנהל את הצוות הזה. הסיסמה שלך נכנסת לכל הצוותים בכל מקרה. את הסיסמה שולחים למפקד בנפרד מהקישור. עם הסיסמה הוא רואה ומנהל רק את ${esc(t.name)}: אנשים, קלפים, שלבים ותזמון.</p>
`);
  },

  vPush() {
    const d = this.d, P = d.push;
    if (!P) return `<h3 class="sec">התראות</h3><section class="glass"><p class="sub" style="margin:0">כדי לשלוח התראות ישירות לטלפונים צריך לעדכן את קוד השרת ב-Apps Script.</p></section>`;
    const people = this.members().filter(p => !p.removed), on = people.filter(p => P.on.indexOf(p.id) >= 0), off = people.filter(p => P.on.indexOf(p.id) < 0);
    return `<h3 class="sec">התראות <small>${on.length}/${people.length} הפעילו</small></h3><section class="glass">
      ${P.ready ? '' : '<p class="err" style="margin:0 0 8px">השרת לא מצליח לחתום על התראות. כדאי לבדוק שהקוד עודכן לגרסה האחרונה.</p>'}
      <p class="sub" style="margin:0">ההתראות נשלחות לבד: כשנפתח קלף, וכשהכתיבה נפתחת או נסגרת. כאן אפשר לשלוח גם הודעה משלך.</p>
      ${off.length ? `<div class="miss" style="margin-top:8px"><b>עוד לא הפעילו:</b> ${off.map(p => esc(p.name)).join(', ')}</div>` : ''}
      <label class="field"><span>הודעה לכולם</span><textarea class="input" id="pushBody" maxlength="300" rows="2" placeholder="למשל: מחר ב-20:00 נפתח הקלף האחרון 💙"></textarea></label>
      <div class="btns"><button class="btn ghost" data-act="aPush">🔔 שליחה לכל מי שהפעיל התראות</button></div></section>`;
  },

  vPeople() {
    const d = this.d, all = this.members().sort((a, b) => (a.removed - b.removed) || (a.role === b.role ? 0 : a.role === 'trainee' ? -1 : 1));
    const many = this.teams().length > 1;
    const role = p => {
      if (p.role !== 'staff') return 'חניך';
      const other = (p.teams || []).filter(x => x !== this.tid());
      if (!many || !other.length) return 'סגל';
      return this.sup() ? `סגל · גם ב${other.map(x => this.teamName(x)).join(', ')}` : `סגל · גם בצוותים אחרים`;
    };
    const row = p => `<div class="prow ${p.removed ? 'off' : ''}">${av(p.id, p.name, 's')}<div class="nm">${esc(p.name)}<small>${esc(role(p))}${p.removed ? ' · הוסר' : ''}</small></div>
      ${p.removed ? '' : `<button class="mini-btn wa" data-act="aWa" data-id="${p.id}">${I.wa}שליחה</button><button class="mini-btn" data-act="aCopy" data-id="${p.id}" aria-label="העתקת הקישור של ${esc(p.name)}">${I.copy}</button>`}
      <button class="mini-btn" data-act="aEdit" data-id="${p.id}" aria-label="עוד פעולות ל${esc(p.name)}">${I.more}</button></div>`;
    let h = `<p class="note" style="margin-top:4px">לכל אחד קישור אישי שנכנס בלי סיסמה. ״שליחה״ פותח וואטסאפ עם הודעה מוכנה, ובוחרים למי לשלוח.${many ? ' איש סגל שכותב לכמה צוותים מקבל קישור אחד לכולם.' : ''}</p><div class="list">`;
    h += all.length ? all.map(row).join('') : `<div class="item"><span class="tx"><span>עוד אין כאן אף אחד. מוסיפים למטה.</span></span></div>`;
    h += `</div>`;
    const others = d.scope && this.sup() ? d.people.filter(p => p.role === 'staff' && !p.removed && !this.inTeam(p)) : [];
    if (others.length) {
      h += `<h3 class="sec">סגל מצוותים אחרים</h3><div class="list">${others.map(p => `<div class="prow">${av(p.id, p.name, 's')}<div class="nm">${esc(p.name)}<small>${esc((p.teams || []).map(x => this.teamName(x)).join(', ') || 'בלי צוות')}</small></div>
        <button class="mini-btn" data-act="aJoin" data-id="${p.id}">+ גם ל${esc(this.teamName(this.tid()))}</button></div>`).join('')}</div>`;
    }
    h += `<h3 class="sec">הוספה${many ? ` ל${esc(this.teamName(this.tid()))}` : ''}</h3><section class="glass">
      <label class="field" style="margin-top:0"><span>שם, או כמה שמות (אחד בכל שורה)</span><textarea class="input" id="nName" rows="3" placeholder="למשל: המ״פ"></textarea></label>
      <div class="field"><span>תפקיד</span><div class="seg" id="nRole"><button data-r="trainee" class="on">חניך</button><button data-r="staff">סגל (כותב בלבד)</button></div></div>
      <div class="btns"><button class="btn" data-act="aAdd">הוספה</button></div>
      <p class="note" style="margin-bottom:0">סגל כותב קלפים לחניכים ולא מקבל קלפים. חניך כותב, מקבל, וכותב מכתב לעצמו.</p></section>`;
    return h;
  },

  vCards() {
    const d = this.d, tr = this.trainees();
    if (!tr.length) return `<div class="empty"><h2>אין חניכים</h2></div>`;
    if (!tr.some(p => p.id === this.sel)) this.sel = tr[0].id;
    const sel = this.sel, ord = d.order && d.order[sel], per = d.reveal.per[sel];
    let cards = d.cards.filter(c => c.to === sel);
    if (ord) cards.sort((a, b) => (ord.indexOf(a.id) + 1 || 999) - (ord.indexOf(b.id) + 1 || 999));
    else cards.sort((a, b) => a.created - b.created);
    let h = `<div class="scrollx">${tr.map(p => `<button class="namechip ${p.id === sel ? 'on' : ''}" data-act="aSel" data-id="${p.id}">${esc(p.name)} <i>${this.got(p.id).length}</i></button>`).join('')}</div>`;
    h += `<div class="row" style="margin:4px 4px 12px"><div class="grow sub">${cards.length ? `${cards.length} קלפים ל${esc(this.name(sel))}` : `עוד לא נכתבו קלפים ל${esc(this.name(sel))}`}${d.letters[sel] ? ' · כתב מכתב לעצמו ✉️' : ''}</div>
      ${cards.some(c => !c.hidden) ? `<button class="mini-btn" data-act="aPdfOpen" data-id="${sel}">${I.file} PDF</button>` : ''}</div>`;
    h += cards.map(c => {
      const pos = ord ? ord.indexOf(c.id) : -1;
      const st = [];
      if (pos >= 0) st.push(per && pos < per.open ? '<span class="ab gr">נפתח</span>' : `<span class="ab">סבב ${pos + 1}</span>`);
      if (c.opened) st.push('<span class="ab">נקרא</span>');
      if (c.hidden) st.push('<span class="ab rd">מוסתר</span>');
      const w = d.people.find(p => p.id === c.from);
      return `<article class="paper reader acard ${c.hidden ? 'hid' : ''}">
        <div class="hd">${av(c.from, this.name(c.from), 's')}<div class="who"><small>מאת</small><b style="font-size:21px">${esc(this.name(c.from))}${w && w.role === 'staff' ? '<span class="tag">סגל</span>' : ''}</b></div><time>${esc(dateShort(c.updated))}</time></div>
        <div class="body" style="font-size:18px">${esc(c.text)}</div>${photosHTML(c.photos)}${c.audio ? playerHTML(c.audio, c.audioDur) : ''}
        <div class="meta">${st.join('')}<span class="grow" style="flex:1"></span><button class="mini-btn" style="background:rgba(29,36,66,.08);color:#1d2442;box-shadow:none" data-act="aHide" data-id="${c.id}" data-h="${c.hidden ? 0 : 1}">${c.hidden ? 'החזרה' : 'הסתרה'}</button></div></article>`;
    }).join('');
    if (cards.length) h += `<p class="note">״הסתרה״ מוציאה קלף מהחבילה, למשל אם משהו בו לא מתאים. ההסתרה פועלת גם אחרי שהכתיבה נסגרת.</p>`;
    return h;
  },

  vSched() {
    const d = this.d, R = d.reveal, rule = R.rule, viewing = d.phase === 'viewing';
    const can = (d.caps || []).includes('end'), endMode = rule.mode === 'end';
    const mode = !can ? 'daily' : this.schedMode || (endMode ? 'end' : 'daily');   // the end-date mode only shows once the server has it
    const pad = n => String(n).padStart(2, '0');
    const dval = ms => { const x = new Date(ms); return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`; };
    const tval = ms => { const x = new Date(ms); return `${pad(x.getHours())}:${pad(x.getMinutes())}`; };
    const endAt = rule.end || (() => { const x = new Date(serverNow() + 7 * 864e5); x.setHours(20, 0, 0, 0); return +x; })();
    const desc = endMode ? `עד ${dateShort(rule.end)} ב־${hhmm(rule.end)}, בין ${rule.from} ל־${rule.to}`
      : !rule.auto ? 'פתיחה ידנית בלבד' : !rule.days.length ? 'לא נבחרו ימים' : `${rule.days.length === 7 ? 'כל יום' : 'בימים ' + rule.days.map(x => DAYS[x]).join(' ')} ב־${rule.time}`;
    const last = R.projection && R.projection.length ? R.projection[R.projection.length - 1] : null;
    let status;
    if (!viewing) status = `התזמון יתחיל לפעול כשתסגרו את הכתיבה. כרגע: ${desc}.`;
    else if (R.N && R.count >= R.N) status = 'כל הקלפים נפתחו 🎉';
    else if (R.next) status = `הקלף הבא ${when(R.next)}${last && last !== R.next ? `. האחרון ${when(last)}` : ''}.`;
    else status = 'הפתיחה האוטומטית מושהית. אפשר לפתוח ידנית.';
    let h = `<section class="glass"><b style="font:700 19px var(--h)">${viewing ? `נפתחו ${R.count} מתוך ${R.N} סבבים` : 'תזמון הפתיחה'}</b>
      <p class="sub" style="margin:4px 0 0">${esc(status)}</p>
      ${viewing && R.next && R.next - serverNow() < 864e5 ? `<div class="count" style="font-size:30px" data-cd="${R.next}">${countdown(R.next - serverNow())}</div>` : ''}
      ${viewing && R.N ? `<div class="bar2"><i style="width:${(R.count / R.N) * 100}%"></i></div>` : ''}</section>`;
    h += `<section class="glass" style="margin-top:12px">${!can ? '' : `
      <div class="field" style="margin-top:0"><span>איך נפתחים הקלפים</span><div class="seg" id="sMode"><button data-m="daily" class="${mode === 'daily' ? 'on' : ''}" data-act="aSchedMode">כל יום בשעה קבועה</button><button data-m="end" class="${mode === 'end' ? 'on' : ''}" data-act="aSchedMode">עד תאריך סיום</button></div></div>`}`;
    if (mode === 'end') {
      h += can ? `<p class="sub" style="margin:10px 0 0">הקלפים מתפזרים באופן שווה על שעות היום, מסגירת הכתיבה ועד הסיום. המכתב לעצמי נפתח לכולם יחד, ברגע הסיום.</p>
        <div class="row2"><label class="field"><span>תאריך הסיום</span><input class="input" type="date" id="sEndD" value="${dval(endAt)}" style="direction:ltr;text-align:right"></label>
        <label class="field"><span>שעת הסיום</span><input class="input" type="time" id="sEndT" value="${tval(endAt)}" style="direction:ltr;text-align:right"></label></div>
        <div class="row2"><label class="field"><span>פותחים משעה</span><input class="input" type="time" id="sFrom" value="${esc(rule.from || '08:00')}" style="direction:ltr;text-align:right"></label>
        <label class="field"><span>עד שעה</span><input class="input" type="time" id="sTo" value="${esc(rule.to || '22:00')}" style="direction:ltr;text-align:right"></label></div>
        <div class="btns"><button class="btn" data-act="aRuleEnd">שמירת התזמון</button></div>`
        : `<p class="sub" style="margin:10px 0 0">הקלפים יתפזרו על שעות היום עד תאריך שתבחר, והמכתב לעצמי ייפתח לכולם ברגע הסיום.</p>
        <p class="err" style="margin:8px 0 0">זמין אחרי עדכון הסקריפט.</p>`;
    } else {
      h += `<div class="row" style="margin-top:12px"><div class="grow"><b>פתיחה אוטומטית</b><div class="sub">כל פעם נפתח לכל חניך הקלף הבא שלו</div></div><input type="checkbox" class="sw" id="sAuto" ${rule.auto && !endMode ? 'checked' : ''} aria-label="פתיחה אוטומטית"></div>
      <label class="field"><span>שעה</span><input class="input" type="time" id="sTime" value="${esc(rule.time)}" style="direction:ltr;text-align:right"></label>
      <div class="field"><span>ימים</span><div class="days" id="sDays">${DAYS.map((l, i) => `<button data-d="${i}" class="${rule.days.includes(i) ? 'on' : ''}" aria-pressed="${rule.days.includes(i)}">${l}</button>`).join('')}</div></div>
      <div class="btns"><button class="btn" data-act="aRule">שמירת התזמון</button></div>`;
    }
    h += `</section>`;
    if (viewing && R.count < R.N) {
      h += `<section class="glass" style="margin-top:12px"><b>פתיחה ידנית</b><p class="sub" style="margin:4px 0 0">פותח עכשיו לכל החניכים את הקלף הבא, בלי לחכות למועד הבא. התזמון ממשיך כרגיל אחרי זה.</p>
        <div class="btns"><button class="btn ghost" data-act="aOpenNow">פתיחת קלף עכשיו לכולם</button></div></section>`;
    }
    const rows = [];
    (R.times || []).forEach((t, i) => rows.push(`<div class="kv"><span>סבב ${i + 1}</span><b>${esc(dateShort(t))} · ${esc(hhmm(t))}</b></div>`));
    (R.projection || []).forEach((t, i) => rows.push(`<div class="kv" style="opacity:.6"><span>סבב ${R.count + i + 1} (מתוכנן)${R.count + i + 1 === R.N && endMode ? ' · המכתב' : ''}</span><b>${esc(dateShort(t))} · ${esc(hhmm(t))}</b></div>`));
    if (rows.length) h += `<h3 class="sec">סבבים</h3><section class="glass" style="padding-top:6px;padding-bottom:6px">${rows.join('')}</section>`;
    return h;
  },

  // actions
  async phase(p) {
    const d = this.d;
    const rule = d.reveal.rule;
    const msg = p === 'writing' ? (d.phase === 'viewing' ? 'לחזור לשלב הכתיבה? הערבוב יתבטל ואפשר יהיה לכתוב שוב.' : 'לפתוח את הכתיבה? כל מי שיש לו קישור יוכל לכתוב ולערוך.')
      : p === 'viewing' ? `${(() => { const noL = this.trainees().filter(x => !d.letters[x.id]); return noL.length ? `⚠️ עוד לא כתבו מכתב לעצמם (${noL.length}): ${noL.map(x => x.name).join(', ')}.\nאחרי הסגירה כבר לא יוכלו לכתוב.\n\n` : ''; })()}לסגור את הכתיבה ולהתחיל את הפתיחה?\nאחרי זה אי אפשר לכתוב או לערוך. הקלפים יתערבבו, ${rule.mode === 'end' ? `ויתפזרו עד ${dateShort(rule.end)} ב־${hhmm(rule.end)}` : rule.auto && rule.days.length ? `והראשון ייפתח לפי התזמון (${rule.time})` : 'והפתיחה תהיה ידנית'}.`
        : 'לחזור לשלב ההכנה? הכתיבה תיסגר עד שתפתחו אותה שוב.';
    if (!confirm(msg)) return;
    await this.act('adm.phase', { phase: p }, p === 'viewing' ? 'הכתיבה נסגרה. ימי הפתיחה התחילו ✓' : 'עודכן ✓');
  },
  sendWa(text) {
    window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener');
  },
  personMsg(p) {
    return `היי ${p.name} 💌\nזה הקישור האישי שלך ל״${APP_NAME}״ של ${COURSE}:\n${this.link(p)}\n\nהקישור אישי, לא להעביר הלאה. הוא פותח את הקלפים שלך.\nטיפ: אחרי שנכנסים, ״שיתוף״ ← ״הוספה למסך הבית״, ומשם להפעיל 🔔 התראות כדי לדעת כשנפתח לך קלף.`;
  },
  async copy(text, ok) {
    try { await navigator.clipboard.writeText(text); toast(ok || 'הועתק ✓'); }
    catch (e) { prompt('להעתקה:', text); }
  },
  edit(id) {
    const p = this.d.people.find(x => x.id === id);
    if (!p) return;
    openSheet(`<div class="grab"></div><div class="shd"><button class="tbtn" data-act="closeSheet">ביטול</button><b>${esc(p.name)}</b><button class="tbtn strong" data-act="aSavePerson" data-id="${p.id}">שמירה</button></div>
      <label class="field" style="margin-top:0"><span>שם</span><input class="input" id="eName" maxlength="40" value="${esc(p.name)}"></label>
      <div class="field"><span>תפקיד</span><div class="seg" id="eRole"><button data-r="trainee" class="${p.role === 'trainee' ? 'on' : ''}">חניך</button><button data-r="staff" class="${p.role === 'staff' ? 'on' : ''}">סגל (כותב בלבד)</button></div></div>
      ${p.role === 'staff' && this.d.scope && this.sup() && this.teams().length > 1 ? `<div class="field"><span>כותב לצוותים</span><div class="tsel" id="eTeams">${this.teams().map(t => `<button data-t="${esc(t.id)}" class="${(p.teams || []).includes(t.id) ? 'on' : ''}" aria-pressed="${(p.teams || []).includes(t.id)}">${esc(t.name)}</button>`).join('')}</div></div>` : ''}
      <div class="kv" style="margin-top:14px"><span>הקישור האישי</span><b><button class="link" data-act="aCopy" data-id="${p.id}" style="padding:0">העתקה</button></b></div>
      <div class="btns" style="flex-direction:column">
        <button class="btn ghost" data-act="aToken" data-id="${p.id}">יצירת קישור חדש (הישן יפסיק לעבוד)</button>
        <button class="btn ghost ${p.removed ? '' : 'danger'}" data-act="aRemove" data-id="${p.id}" data-r="${p.removed ? 1 : 0}">${p.removed ? 'החזרה לרשימה' : 'הסרה מהרשימה'}</button></div>
      <p class="note">הסרה לא מוחקת קלפים שהוא כבר כתב. מי שהוסר לא יכול להיכנס, ואי אפשר לכתוב לו.</p>`);
  },
  async pdfFor(id) {
    const d = this.d, ord = d.order && d.order[id];
    let cards = d.cards.filter(c => c.to === id && !c.hidden);
    if (ord) cards.sort((a, b) => (ord.indexOf(a.id) + 1 || 999) - (ord.indexOf(b.id) + 1 || 999));
    const name = this.name(id);
    openSheet(`<div class="grab"></div><div class="shd"><span style="min-width:64px"></span><b>PDF של ${esc(name)}</b><button class="tbtn strong" data-act="closeSheet">סגירה</button></div>
      <p class="sub">כל ${cards.length} הקלפים שנכתבו ל${esc(name)}, עם התמונות. בלי המכתב לעצמו, שהוא פרטי. מתאים למשל למי שלא היה בימי הפתיחה.</p>${PdfUI.html('adm-' + id)}`);
    this.pdfCards = { id, name, cards };
  },
  async pdfMake(btn) {
    const P = this.pdfCards;
    if (!P) return;
    await PdfUI.make(btn, async progress => {
      const blob = await Pdf.build({
        title: COURSE, name: P.name, letter: null, team: this.teamOf(P.id), range: COURSE_DATES, quote: COURSE_QUOTE,
        cards: P.cards.map(c => { const w = this.d.people.find(p => p.id === c.from); return { from: this.name(c.from), staff: w && w.role === 'staff', text: c.text, photos: c.photos || [], at: null }; }),
        image: id => Media.blob(id, true), progress
      });
      return { blob, name: pdfName(COURSE, P.name) };
    });
  }
};

// ======================================================================
// Clicks and inputs
// ======================================================================
// ======================================================================
// First-time setup, all from the phone: server code → Apps Script → connect → config.js.
// Shown on #admin while config.js is still empty.
// ======================================================================
function copyNow(text) {
  // Has to run inside the tap itself, or iOS refuses.
  const legacy = () => {
    const ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
    document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, text.length);
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { /* not supported */ }
    ta.remove();
    return ok;
  };
  if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text).then(() => true, legacy);
  return Promise.resolve(legacy());
}
const W = {
  code: '',
  // On GitHub Pages the address tells where the files live: owner.github.io/repo/folder/…
  gh() {
    const m = location.hostname.match(/^([\w-]+)\.github\.io$/i);
    if (!m) return null;
    const segs = location.pathname.split('/').filter(Boolean);
    if (segs.length && /\.[a-z0-9]+$/i.test(segs[segs.length - 1])) segs.pop();
    return { owner: m[1], repo: segs.length ? segs[0] : m[1] + '.github.io', dir: segs.slice(1).map(x => x + '/').join('') };
  },
  line: url => `window.TBF_API = '${url}';\n`,
  start() {
    setHeader('התקנה', COURSE);
    setTabs(null);
    fetch('server/Code.gs', { cache: 'no-store' }).then(r => (r.ok ? r.text() : '')).then(t => { this.code = t; }).catch(() => {});
    this.render();
  },
  render() {
    const url = ls.get('tbf_api_new') || '', ready = !!(url && ls.get('tbf_pw'));
    const g = this.gh(), edit = g ? `https://github.com/${g.owner}/${g.repo}/edit/main/${g.dir}config.js` : '';
    const k = t => `<span class="k">${t}</span>`;
    main(`<section class="glass" style="margin-top:6px"><h2 style="margin:0 0 6px;font:700 21px/1.3 var(--h)">התקנה, פעם אחת</h2>
      <p class="sub" style="margin:0">ארבעה צעדים, הכול מהטלפון. בסוף יש לך שרת משלך בחשבון הגוגל (הקלפים, התמונות וההקלטות נשמרים ב-Drive שלך), והאתר מחובר אליו.</p></section>
    <section class="glass wz"><span class="n">1</span><div class="b"><b>מעתיקים את קוד השרת</b>
      <p>זה הקוד שמנהל את הקלפים ופותח אותם בזמן.</p>
      <div class="btns"><button class="btn ghost" data-act="wCode">${I.copy}העתקת הקוד</button></div>
      <p class="note" style="margin:8px 0 0">לא מצליח להעתיק? <button class="link" data-act="wShow" style="padding:0;font-size:13.5px">הצגת הקוד</button>, ואז ״בחירת הכול״ והעתקה.</p>
      <textarea class="input codebox" id="wCodeBox" readonly hidden dir="ltr" aria-label="קוד השרת"></textarea></div></section>
    <section class="glass wz"><span class="n">2</span><div class="b"><b>יוצרים את השרת ב-Google Apps Script</b>
      <ol>
        <li>פותחים <a href="https://script.google.com/create" target="_blank" rel="noopener">פרויקט חדש</a> בחשבון הגוגל שלך. בטלפון, אם האתר מבקש: ״גרסת מחשב״.</li>
        <li>מדביקים את הקוד במקום מה שכתוב בעורך (אם קשה למחוק, אפשר להדביק גם מתחת, זה לא מפריע), ולוחצים ${k('Save')}.</li>
        <li>לוחצים ${k('Deploy')} ואז ${k('New deployment')}. בגלגל השיניים בוחרים ${k('Web app')}.</li>
        <li>בוחרים ${k('Execute as: Me')} וגם ${k('Who has access: Anyone')}, ולוחצים ${k('Deploy')}.</li>
        <li>גוגל מבקשת הרשאה: ${k('Authorize access')}, בוחרים את החשבון, ${k('Advanced')}, ${k('Go to … (unsafe)')}, ${k('Allow')}. זה בסדר: זה הקוד שלך, והוא רץ רק בחשבון שלך.</li>
        <li>מעתיקים את ${k('Web app URL')}, הכתובת שמסתיימת ב־/exec.</li>
      </ol></div></section>
    <section class="glass wz"><span class="n">3</span><div class="b"><b>מחברים ובוחרים סיסמת מנהל</b>
      <label class="field"><span>כתובת ה-Web app</span><input class="input" id="wUrl" dir="ltr" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="https://script.google.com/macros/s/…/exec" value="${esc(url)}"></label>
      <label class="field"><span>סיסמת מנהל (לפחות 4 תווים)</span><input class="input" type="password" id="wPw" autocomplete="new-password"></label>
      <label class="field"><span>שוב, לאימות</span><input class="input" type="password" id="wPw2" autocomplete="new-password" enterkeyhint="go"></label>
      <div class="err" id="wErr"></div>
      <div class="btns"><button class="btn" data-act="wConnect">${ready ? 'חיבור מחדש' : 'חיבור'}</button></div>
      ${ready ? '<p class="okline">✓ השרת מחובר והסיסמה נשמרה בטלפון הזה.</p>' : ''}</div></section>
    <section class="glass wz ${ready ? '' : 'dim'}"><span class="n">4</span><div class="b"><b>שומרים את הכתובת באתר</b>
      <p>${g ? `מעתיקים את השורה, פותחים את הקובץ ${k('config.js')} ב-GitHub, מחליפים בו את כל התוכן ולוחצים ${k('Commit changes')}.` : `מעתיקים את השורה ומחליפים בה את כל התוכן של הקובץ ${k('config.js')}.`} אחרי דקה-שתיים האתר מתעדכן, ורענון של הדף הזה פותח את מסך הניהול.</p>
      ${ready ? `<div class="cfg" dir="ltr">${esc(this.line(url))}</div>` : ''}
      <div class="btns"><button class="btn ghost" data-act="wCfg" ${ready ? '' : 'disabled'}>${I.copy}העתקת השורה</button>
      ${g ? `<a class="btn ghost ${ready ? '' : 'off'}" href="${esc(edit)}" target="_blank" rel="noopener">פתיחה ב-GitHub</a>` : ''}</div></div></section>`);
  },
  copyCode() {
    if (!this.code) {
      toast('הקוד עוד נטען, נסו שוב בעוד רגע', true);
      fetch('server/Code.gs', { cache: 'no-store' }).then(r => (r.ok ? r.text() : '')).then(t => { this.code = t; }).catch(() => {});
      return;
    }
    copyNow(this.code).then(ok => toast(ok ? `הקוד הועתק ✓ (${this.code.split('\n').length} שורות)` : 'לא הצלחתי להעתיק. אפשר לפתוח את הקוד ולהעתיק ידנית.', !ok));
  },
  showCode() {
    const box = $('#wCodeBox');
    if (!box) return;
    box.value = this.code || 'הקוד עוד נטען…';
    box.hidden = false;
    box.focus();
    box.setSelectionRange(0, box.value.length);
  },
  copyLine() {
    const url = ls.get('tbf_api_new');
    if (url) copyNow(this.line(url)).then(ok => (ok ? toast('השורה הועתקה ✓') : prompt('להעתקה:', this.line(url))));
  },
  async connect(btn) {
    const err = m => { $('#wErr').textContent = m; };
    const url = $('#wUrl').value.trim(), a = $('#wPw').value, b = $('#wPw2').value;
    if (!/^https:\/\/script\.google\.com\/(a\/[^/]+\/)?macros\/(.+\/)?s\/[\w-]+\/exec$/.test(url)) return err('הכתובת צריכה להיות ה-Web app URL, זו שמתחילה ב-https://script.google.com ומסתיימת ב-/exec.');
    if (a.length < 4) return err(ERRS.short);
    if (a !== b) return err('הסיסמאות לא זהות');
    err('');
    btn.disabled = true;
    btn.innerHTML = '<div class="spinner dk"></div> מתחבר…';
    const prev = API;
    API = url;
    try {
      let ping = null;
      try { ping = await (await fetch(url, { cache: 'no-store' })).json(); } catch (e) { /* handled below */ }
      if (!ping || ping.app !== 'team-b-farewell') throw E('wz_ping');
      try { await api('adm.claim', { pw: a }); }
      catch (e) {
        if (e.code !== 'exists') throw e;
        await api('adm', { pw: a });            // already claimed: fine if it is the same password
      }
      ls.set('tbf_api_new', url);
      ls.set('tbf_pw', a);
      toast('מחובר ✓');
      this.render();
      const s4 = $('.wz:last-of-type');
      if (s4) s4.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } catch (e) {
      btn.disabled = false;
      btn.textContent = 'חיבור';
      err(e.code === 'wz_ping' ? 'השרת לא עונה בכתובת הזו. בודקים שזה ה-Web app URL, ושבחרתם Who has access: Anyone.'
        : e.code === 'unauthorized' ? 'לשרת הזה כבר יש סיסמת מנהל אחרת.' : errMsg(e));
    } finally { API = prev; }
  }
};

const ACT = {
  reload: () => location.reload(),
  refresh: () => userRefresh(),
  closeSheet: () => closeSheet(),
  tab: b => {
    const app = IS_ADMIN ? A : T;
    app.tab = b.dataset.tab;
    if (!IS_ADMIN) T.justOpened = null;
    app.render();
    window.scrollTo(0, 0);
  },
  tipOff: () => { ls.set('tbf_tip', 1); T.render(); },
  compose: b => Composer.open(b.dataset.id),
  flip: b => T.flip(b),
  nextSealed: () => { T.justOpened = null; T.render(); window.scrollTo({ top: 0, behavior: 'smooth' }); },
  saveLetter: b => T.saveLetter(b),
  readMine: b => T.readMine(b.dataset.id),
  readCard: b => T.readCard(b.dataset.id),
  play: b => togglePlay(b),
  zoom: b => { const img = $('img', b); if (img && img.src) lightbox(img.src); },
  pdfMake: b => (String(b.dataset.for).indexOf('adm-') === 0 ? A.pdfMake(b) : T.pdf(b)),
  pdfSave: () => PdfUI.save(),
  // composer
  cClose: () => closeSheet(),
  cSave: () => Composer.save(),
  cDelete: () => Composer.del(),
  cAddPhoto: () => { const i = $('#pickPhoto'); i.value = ''; i.click(); },
  cRmPhoto: b => { const st = Composer.st; if (!st) return; st.photos.splice(+b.dataset.i, 1); st.dirty = true; Composer.renderAtt(); },
  cRec: () => Composer.recStart(),
  cRecStop: () => Composer.recStop(),
  cPickAudio: () => { const i = $('#pickAudio'); i.value = ''; i.click(); },
  cRmAudio: () => { const st = Composer.st; if (!st) return; stopPlayers($('#catt')); st.audio = null; st.dirty = true; Composer.renderAtt(); },
  // admin
  aLogin: async () => {
    const pw = $('#apw').value;
    if (!pw) return;
    A.pw = pw;
    try { const r = await api('adm', { pw }); ls.set('tbf_pw', pw); A.set(r); }
    catch (e) {
      if (e.code === 'no_admin') return A.claim();
      A.pw = '';
      $('#aerr').textContent = e.code === 'unauthorized' ? 'הסיסמה שגויה' : errMsg(e);
    }
  },
  aClaim: async () => {
    const a = $('#apw').value, b = $('#apw2').value;
    if (a.length < 4) return ($('#aerr').textContent = ERRS.short);
    if (a !== b) return ($('#aerr').textContent = 'הסיסמאות לא זהות');
    try { const r = await api('adm.claim', { pw: a }); A.pw = a; ls.set('tbf_pw', a); A.set(r); toast('הסיסמה נשמרה ✓'); }
    catch (e) { $('#aerr').textContent = errMsg(e); }
  },
  aLogout: () => { ls.del('tbf_pw'); A.pw = ''; A.d = null; A.login(); },
  aPhase: b => A.phase(b.dataset.p),
  aOpenNow: async () => { if (confirm('לפתוח עכשיו את הקלף הבא לכל החניכים?')) await A.act('adm.open', {}, 'נפתח קלף לכולם ✓'); },
  aToggle: b => { A.open = A.open === b.dataset.id ? null : b.dataset.id; A.render(); },
  aSeeCards: b => { A.sel = b.dataset.id; A.tab = 'cards'; A.render(); window.scrollTo(0, 0); },
  aSel: b => { A.sel = b.dataset.id; A.render(); },
  aWa: b => { const p = A.d.people.find(x => x.id === b.dataset.id); if (p) A.sendWa(A.personMsg(p)); },
  aCopy: b => { const p = A.d.people.find(x => x.id === b.dataset.id); if (p) A.copy(A.link(p), `הקישור של ${p.name} הועתק ✓`); },
  aPush: async b => {
    const body = ($('#pushBody').value || '').trim();
    if (!body) return toast('צריך לכתוב הודעה', true);
    b.disabled = true;
    try { const r = await api('adm.push', { pw: A.pw, body, title: APP_NAME }); A.adopt(r); $('#pushBody').value = ''; toast(`נשלח ל-${r.sent} ✓`); A.render(); }
    catch (e) { toast(errMsg(e), true); b.disabled = false; }
  },
  bell: () => Push.sheet(),
  aCopyCode: () => {
    if (!A.code) return toast('הקוד עוד נטען, נסו שוב בעוד רגע', true);
    copyNow(A.code).then(ok => toast(ok ? `קוד השרת הועתק ✓ (${A.code.split('\n').length} שורות)` : 'לא הצלחתי להעתיק', !ok));
  },
  pushOn: b => Push.act(b, () => Push.enable(), 'ההתראות הופעלו ✓'),
  pushOff: b => Push.act(b, () => Push.disable(), 'ההתראות כובו'),
  pushTest: b => Push.act(b, () => api('push.test', { t: TOKEN }), 'נשלחה התראת ניסיון. היא תגיע תוך כמה שניות.'),
  aEdit: b => A.edit(b.dataset.id),
  aSavePerson: async b => {
    const name = $('#eName').value.trim(), role = $('#eRole .on').dataset.r;
    if (!name) return toast(ERRS.no_name, true);
    const body = { id: b.dataset.id, name, role };
    if ($('#eTeams')) body.teams = $$('#eTeams button.on').map(x => x.dataset.t);
    if (await A.act('adm.person', body, 'נשמר ✓')) closeSheet(true);
  },
  aToken: async b => {
    if (!confirm('ליצור קישור חדש? הקישור הקודם יפסיק לעבוד, וצריך לשלוח את החדש.')) return;
    if (await A.act('adm.token', { id: b.dataset.id }, 'נוצר קישור חדש ✓')) closeSheet(true);
  },
  aRemove: async b => {
    const restore = b.dataset.r === '1';
    if (!restore && !confirm('להסיר מהרשימה?')) return;
    if (await A.act('adm.remove', { id: b.dataset.id, restore }, restore ? 'הוחזר ✓' : 'הוסר')) closeSheet(true);
  },
  aAdd: async () => {
    const names = $('#nName').value.split(/\n+/).map(x => x.trim()).filter(Boolean), role = $('#nRole .on').dataset.r;
    if (!names.length) return toast(ERRS.no_name, true);
    if (names.length === 1) return A.act('adm.person', { name: names[0], role }, `${names[0]} נוסף ✓`);
    await A.act('adm.people', { names: names.join('\n'), role }, `נוספו ${names.length} ✓`);
  },
  aTeam: b => { A.team = b.dataset.id; ls.set('tbf_team', A.team); A.sel = null; A.open = null; A.load(); },
  aTeamSheet: b => A.teamSheet(b.dataset.id),
  aTeamAdd: async () => {
    const name = $('#tNew').value.trim();
    if (!name) return toast(ERRS.no_name, true);
    if (await A.act('adm.team.add', { name }, `${name} נוסף ✓`)) { A.tab = 'people'; A.render(); window.scrollTo(0, 0); }
  },
  aTeamName: async b => { if (await A.act('adm.team.edit', { team: b.dataset.id, name: $('#tName').value.trim() }, 'השם נשמר ✓')) closeSheet(true); },
  aTeamPw: async b => {
    const next = $('#tPw').value;
    if (next.length < 4) return toast(ERRS.short, true);
    if (await A.act('adm.team.pw', { team: b.dataset.id, next }, 'הסיסמה של המפקד נשמרה ✓')) closeSheet(true);
  },
  aTeamPwOff: async b => { if (confirm('לבטל את סיסמת המפקד? הוא לא יוכל להיכנס יותר.') && await A.act('adm.team.pw', { team: b.dataset.id, clear: true }, 'הסיסמה בוטלה')) closeSheet(true); },
  aJoin: async b => {
    const p = A.d.people.find(x => x.id === b.dataset.id);
    if (p) await A.act('adm.person', { id: p.id, name: p.name, role: 'staff', teams: (p.teams || []).concat([A.tid()]) }, `${p.name} כותב עכשיו גם ל${A.teamName(A.tid())} ✓`);
  },
  aCopyText: b => A.copy(b.dataset.text),
  aHide: async b => {
    const hide = b.dataset.h === '1';
    if (hide && !confirm('להסתיר את הקלף הזה? הוא לא ייפתח לחניך.')) return;
    await A.act('adm.hide', { id: b.dataset.id, hidden: hide }, hide ? 'הקלף הוסתר' : 'הקלף הוחזר');
  },
  aRemindLetter: async () => {
    const ids = A.trainees().filter(p => !A.d.letters[p.id]).map(p => p.id);
    if (!ids.length) return;
    try { const r = await api('adm.push', { pw: A.pw, ids, title: APP_NAME, body: 'עוד לא כתבת מכתב לעצמך ✉️ זה חובה, וזה ייפתח רק לך, כקלף האחרון.' }); A.adopt(r); toast(`התזכורת נשלחה ל-${r.sent} ✓`); A.render(); }
    catch (e) { toast(errMsg(e), true); }
  },
  aSchedMode: b => { A.schedMode = b.dataset.m; A.render(); },
  aRuleEnd: async () => {
    const dd = $('#sEndD').value, tt = $('#sEndT').value || '20:00', from = $('#sFrom').value, to = $('#sTo').value;
    if (!dd) return toast('צריך לבחור תאריך סיום', true);
    const end = new Date(`${dd}T${tt}`).getTime();
    if (!(end > serverNow())) return toast('תאריך הסיום עבר', true);
    if (!from || !to || from >= to) return toast('שעות הפתיחה לא תקינות', true);
    if (await A.act('adm.rule', { mode: 'end', end, from, to }, 'התזמון נשמר ✓')) A.schedMode = null;
  },
  aRule: async () => {
    const days = $$('#sDays button.on').map(x => +x.dataset.d);
    const auto = $('#sAuto').checked, time = $('#sTime').value || '20:00';
    if (auto && !days.length) return toast('צריך לבחור לפחות יום אחד', true);
    if (await A.act('adm.rule', { mode: 'daily', auto, time, days }, 'התזמון נשמר ✓')) A.schedMode = null;
  },
  aPw: async () => {
    const next = $('#sPw').value;
    if (next.length < 4) return toast(ERRS.short, true);
    if (await A.act('adm.pw', { next }, 'הסיסמה הוחלפה ✓')) { A.pw = next; ls.set('tbf_pw', next); }
  },
  aPdfOpen: b => A.pdfFor(b.dataset.id),
  aBackup: b => Backup.run(b),
  // setup
  wCode: () => W.copyCode(),
  wShow: () => W.showCode(),
  wCfg: () => W.copyLine(),
  wConnect: b => W.connect(b)
};

document.addEventListener('click', e => {
  const seg = e.target.closest('.seg button, .days button, .tsel button');
  if (seg && !seg.dataset.act) {
    if (seg.closest('.seg')) $$('button', seg.parentNode).forEach(x => x.classList.toggle('on', x === seg));
    else { seg.classList.toggle('on'); seg.setAttribute('aria-pressed', seg.classList.contains('on')); }
    return;
  }
  const b = e.target.closest('[data-act]');
  if (!b || b.disabled || b.dataset.busy) return;
  const f = ACT[b.dataset.act];
  if (!f) return;
  e.preventDefault();
  const r = f(b, e);
  if (r && typeof r.then === 'function') {
    b.dataset.busy = '1';                                         // a second tap is ignored at once
    const t = setTimeout(() => b.classList.add('busy'), 120);     // quick answers don't flash a spinner
    b.setAttribute('aria-busy', 'true');
    r.catch(() => {}).finally(() => { clearTimeout(t); delete b.dataset.busy; b.classList.remove('busy'); b.removeAttribute('aria-busy'); });
  }
});
document.addEventListener('keydown', e => {
  if (e.key !== 'Enter') return;
  if (e.target.id === 'wPw2') { e.preventDefault(); $('[data-act="wConnect"]').click(); return; }
  if (e.target.id === 'apw' || e.target.id === 'apw2') { e.preventDefault(); ($('[data-act="aClaim"]') || $('[data-act="aLogin"]')).click(); }
});
document.addEventListener('input', e => {
  if (e.target.id === 'ltext' && T.d) ls.set('tbf_draft_L_' + T.d.me.id, JSON.stringify({ text: e.target.value, at: serverNow() }));
});
$('#pickPhoto').addEventListener('change', e => { if (e.target.files && e.target.files.length) Composer.addPhotos(e.target.files); });
$('#pickAudio').addEventListener('change', e => { if (e.target.files && e.target.files[0]) Composer.pickAudio(e.target.files[0]); });
window.addEventListener('pagehide', () => { if (Composer.st && Composer.st.recording) Composer.recStop(true); });
window.addEventListener('hashchange', () => location.reload());

// ---------- start ----------
if (IS_ADMIN) A.boot(); else T.boot();
