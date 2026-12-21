/**
 * נפרדים: השרת (Google Apps Script), לכל הצוותים.
 *
 * הקוד הזה רץ בחשבון הגוגל של המנהל ושומר הכול שם: קובץ נתונים אחד (data.json)
 * ותיקיית מדיה ב-Drive. הקלפים נשלחים לחניך רק אחרי שהגיע זמן הפתיחה שלהם,
 * כך שאי אפשר להציץ בהם מוקדם גם מתוך הדפדפן.
 *
 * הפעלה: Deploy → New deployment → Web app,
 *   Execute as: Me,  Who has access: Anyone.
 * את כתובת ה-Web app (מסתיימת ב-/exec) מדביקים ב-config.js של האתר.
 */

const APP = 'team-b-farewell';
const TZ = 'Asia/Jerusalem';
const DEFAULT_TITLE = 'צוות ב׳ נפרדים';
const STAFF_TITLE = 'נפרדים';
const SEED = [];                                 // the names live in the data file, not in the code
const LIMITS = { text: 8000, letter: 8000, reply: 400, photos: 3, upload: 10 * 1024 * 1024, name: 40, title: 60 };
const PHASES = ['setup', 'writing', 'viewing'];

// ---------- entry points ----------

function doGet() {
  try { ensureData_(); } catch (err) { /* the next request tries again */ }
  return out_({ ok: true, app: APP });
}

function doPost(e) {
  let q;
  OUT_ = [];
  try { q = JSON.parse((e && e.postData && e.postData.contents) || '{}'); }
  catch (err) { return out_({ ok: false, error: 'bad_request' }); }
  try {
    ensureData_();
    const r = route_(q || {});
    flush_();                                    // notifications the change asked for
    return out_(r);
  }
  catch (err) { return out_({ ok: false, error: (err && err.code) || 'server', message: String((err && err.message) || err) }); }
}

// Forgot the admin password? In the Apps Script editor choose this function at the top and press Run,
// then open the site with #admin and choose a new one. Only the owner of the script can run it.
// Notifications: choose this function at the top of the editor and press Run, once, after pasting
// a new version of the code. Google asks for permission to send notifications and to check the
// time every few minutes; then deploy a new version (Deploy → Manage deployments → ✏️ → New version).
function setupNotifications() {
  ensureData_();
  vapid_(true);
  ensureTrigger_();
  UrlFetchApp.fetch('https://www.google.com/generate_204', { muteHttpExceptions: true });
  Logger.log('Notifications are ready. Now deploy a new version of the web app.');
}

function resetAdminPassword() {
  mutate_(d => { d.admin = null; });
  Logger.log('Admin password cleared. Open the site with #admin to choose a new one.');
}

function out_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function fail_(code, message) {
  const e = new Error(message || code);
  e.code = code;
  throw e;
}

function now_() { return Date.now(); }

// ---------- storage: one JSON file in Drive, a media folder, daily backups ----------

function props_() { return PropertiesService.getScriptProperties(); }

// Drive sometimes fails for a moment ("Service error: Drive"). Try again a few times before giving up.
function retry_(fn) {
  for (let i = 0; ; i++) {
    try { return fn(); }
    catch (err) { if (i >= 3) throw err; Utilities.sleep(300 * (i + 1)); }
  }
}

// A folder that is really gone (deleted, or in the trash) is made again; a passing error is only retried.
function folder_(key, name, parent) {
  const p = props_(), id = p.getProperty(key);
  if (id) {
    let f = null;
    try { f = retry_(() => DriveApp.getFolderById(id)); } catch (err) { /* gone: make a new one */ }
    if (f && !f.isTrashed()) return f;
  }
  const f = parent ? parent().createFolder(name) : DriveApp.createFolder(name);
  p.setProperty(key, f.getId());
  return f;
}
function rootFolder_() { return folder_('FOLDER_ID', 'צוות ב׳ נפרדים – נתונים'); }
function mediaFolder_() { return folder_('MEDIA_ID', 'מדיה', rootFolder_); }
function backupFolder_() { return folder_('BACKUP_ID', 'גיבויים', rootFolder_); }

// The data file is made once. After that a Drive error is retried and then reported, never answered
// with a new empty file: that would quietly start the whole course over with new links.
function dataFile_() {
  const p = props_(), id = p.getProperty('DATA_ID');
  if (id) return retry_(() => DriveApp.getFileById(id));
  const f = rootFolder_().createFile('data.json', JSON.stringify(fresh_()), 'application/json');
  p.setProperty('DATA_ID', f.getId());
  return f;
}

// Every save bumps a revision, also kept in Script Properties. Before a change, the data file must
// be at least that new, so a slow Drive read can never make a change overwrite the one before it.
// (If it stays older for a few seconds, someone restored a backup by hand: that copy wins.)
// The very first request creates the data file and folders. Done under the lock, so two first
// requests at the same moment can't each make their own data file.
function ensureData_() {
  if (props_().getProperty('DATA_ID')) return;
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) fail_('busy');
  try { dataFile_(); mediaFolder_(); backupFolder_(); }
  finally { lock.releaseLock(); }
}

function load_(forChange) {
  const want = forChange ? Number(props_().getProperty('REV') || 0) : 0;
  for (let i = 0; ; i++) {
    const f = dataFile_();
    const d = migrate_(JSON.parse(retry_(() => f.getBlob().getDataAsString('UTF-8'))));
    if (!want || (d.rev || 0) >= want || i >= 12) return d;
    Utilities.sleep(250);
  }
}

function save_(d) {
  d.updated = now_();
  d.rev = (d.rev || 0) + 1;
  const f = dataFile_(), s = JSON.stringify(d);
  backup_(f);
  retry_(() => f.setContent(s));               // writing the same text twice is harmless
  props_().setProperty('REV', String(d.rev));
}

// Once a day, keep a copy of the data as it was before the first change of that day.
function backup_(f) {
  try {
    const p = props_(), day = localDay_(now_());
    if (p.getProperty('LAST_BACKUP') === day) return;
    backupFolder_().createFile('backup-' + day + '.json', f.getBlob().getDataAsString('UTF-8'), 'application/json');
    p.setProperty('LAST_BACKUP', day);
  } catch (err) { /* a failed backup must not block the change */ }
}

// Every change runs under one lock: read, change, write.
function mutate_(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) fail_('busy');
  try {
    const d = load_(true);
    const r = fn(d);
    save_(d);
    return r;
  } finally {
    lock.releaseLock();
  }
}

// ---------- the data: teams, people, cards ----------
//
// One server holds every team. A team has its own phase, reveal schedule and (optionally) its own
// admin password for its commander. A trainee belongs to one team and sees only it; staff can be
// assigned to several teams and write to the trainees of each. The owner's password (d.admin) sees
// and manages all teams.

function defReveal_(t) { return { base: { count: 0, at: t }, log: [], rule: { auto: true, time: '20:00', days: [0, 1, 2, 3, 4, 5, 6] } }; }

function newTeam_(id, name, title, t) {
  return { id: id, name: name, title: title || (name + ' נפרדים'), phase: 'setup', admin: null, order: null, reveal: defReveal_(t), notified: 0, created: t };
}

function fresh_() {
  const t = now_();
  return {
    v: 2,
    admin: null,
    teams: { b: newTeam_('b', 'צוות ב׳', DEFAULT_TITLE, t) },
    teamOrder: ['b'],
    people: SEED.map((name, i) => ({ id: 'p' + (i + 1), name: name, role: 'trainee', team: 'b', token: token_(), created: t })),
    cards: [],
    letters: {},
    media: {},
    created: t,
    updated: t
  };
}

// Data from before teams (one course) becomes team ב׳, with the same people, links, cards and schedule.
function migrate_(d) {
  const t = now_();
  d.people = d.people || [];
  d.cards = d.cards || [];
  d.letters = d.letters || {};
  d.media = d.media || {};
  if (!d.teams) {
    const T = newTeam_('b', 'צוות ב׳', d.title || DEFAULT_TITLE, d.created || t);
    T.phase = PHASES.indexOf(d.phase) >= 0 ? d.phase : 'setup';
    T.order = d.order || null;
    if (d.reveal) T.reveal = d.reveal;
    T.notified = (d.push && d.push.notified) || 0;
    d.teams = { b: T };
    d.teamOrder = ['b'];
    d.people.forEach(p => { if (p.role === 'staff') p.teams = ['b']; else p.team = 'b'; });
    delete d.title; delete d.phase; delete d.order; delete d.reveal;
    if (d.push) delete d.push.notified;
    d.v = 2;
  }
  d.teamOrder = (d.teamOrder || []).filter((id, i, a) => d.teams[id] && a.indexOf(id) === i);
  Object.keys(d.teams).forEach(id => {
    const T = d.teams[id];
    if (d.teamOrder.indexOf(id) < 0) d.teamOrder.push(id);
    T.id = id;
    if (PHASES.indexOf(T.phase) < 0) T.phase = 'setup';
    T.reveal = T.reveal || defReveal_(t);
  });
  const first = d.teamOrder[0];
  d.people.forEach(p => {
    if (p.role === 'staff') { p.teams = (p.teams || []).filter((x, i, a) => d.teams[x] && a.indexOf(x) === i); delete p.team; }
    else { if (!d.teams[p.team]) p.team = first; delete p.teams; }
  });
  return d;
}

// ---------- small helpers ----------

function token_() { return Utilities.getUuid().replace(/-/g, '').slice(0, 16); }
function newId_(prefix) { return prefix + Utilities.getUuid().replace(/-/g, '').slice(0, 12); }

function clean_(s, max) {
  return String(s == null ? '' : s).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, max);
}

function person_(d, id) { return d.people.find(p => p.id === id) || null; }
function team_(d, id) { return (id && Object.prototype.hasOwnProperty.call(d.teams, id) && d.teams[id]) || null; }
// The teams a person belongs to: a trainee's one team, or the teams a staff member was given.
function teamsOf_(d, p) { return p.role === 'staff' ? (p.teams || []).filter(x => team_(d, x)) : (team_(d, p.team) ? [p.team] : []); }
function inTeam_(p, tid) { return p.role === 'staff' ? (p.teams || []).indexOf(tid) >= 0 : p.team === tid; }
function trainees_(d, tid) { return d.people.filter(p => p.role === 'trainee' && !p.removed && (tid == null || p.team === tid)); }
function members_(d, tid) { return d.people.filter(p => !p.removed && inTeam_(p, tid)); }
function canWrite_(d, me) { return teamsOf_(d, me).some(id => d.teams[id].phase === 'writing'); }
function cardTeam_(d, c) { const to = person_(d, c.to); return to ? to.team : null; }

function shuffle_(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}

function hasLetter_(d, pid) {
  const L = d.letters[pid];
  return !!(L && String(L.text || '').trim());
}

// ---------- time (Israel) ----------

// Minutes east of UTC in Israel at the instant ms.
function offMin_(ms) {
  const z = Utilities.formatDate(new Date(ms), TZ, 'Z');
  const sign = z.charAt(0) === '-' ? -1 : 1;
  return sign * (parseInt(z.substr(1, 2), 10) * 60 + parseInt(z.substr(3, 2), 10));
}

function localDay_(ms) { return Utilities.formatDate(new Date(ms), TZ, 'yyyy-MM-dd'); }

// The instant of a wall-clock time in Israel.
function localMs_(y, m, d, hh, mm) {
  const wall = Date.UTC(y, m - 1, d, hh, mm);
  let t = wall - offMin_(wall) * 60000;
  t = wall - offMin_(t) * 60000;
  return t;
}

function parseTime_(s) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || ''));
  if (!m) return null;
  const hh = +m[1], mm = +m[2];
  if (hh > 23 || mm > 59) return null;
  return { hh: hh, mm: mm };
}

// Scheduled moments of the rule in (a, b], at most max of them.
function moments_(rule, a, b, max) {
  const res = [];
  const tm = parseTime_(rule.time);
  if (!tm || !rule.days || !rule.days.length || max <= 0 || b <= a) return res;
  const days = {};
  rule.days.forEach(x => { days[x] = true; });
  const p = localDay_(a).split('-').map(Number);
  let y = p[0], m = p[1], dd = p[2];
  for (let i = 0; i < 800 && res.length < max; i++) {
    const cal = new Date(Date.UTC(y, m - 1, dd));
    const t = localMs_(cal.getUTCFullYear(), cal.getUTCMonth() + 1, cal.getUTCDate(), tm.hh, tm.mm);
    if (t > b) break;
    if (t > a && days[cal.getUTCDay()]) res.push(t);
    y = cal.getUTCFullYear(); m = cal.getUTCMonth() + 1; dd = cal.getUTCDate() + 1;
  }
  return res;
}

// An end date instead of a daily hour: k moments spread evenly over the daytime hours (from–to,
// Israel time) between a and the end; the last one is the end itself (or the close of that day's window).
function endMoments_(rule, a, k) {
  if (k <= 0) return [];
  const end = Number(rule.end) || 0, f = parseTime_(rule.from) || { hh: 8, mm: 0 }, to = parseTime_(rule.to) || { hh: 22, mm: 0 };
  const wins = [];
  if (end > a) {
    const p = localDay_(a).split('-').map(Number);
    for (let i = 0; i < 400; i++) {
      const cal = new Date(Date.UTC(p[0], p[1] - 1, p[2] + i));
      const y = cal.getUTCFullYear(), m = cal.getUTCMonth() + 1, dd = cal.getUTCDate();
      const ws = Math.max(a, localMs_(y, m, dd, f.hh, f.mm)), we = Math.min(end, localMs_(y, m, dd, to.hh, to.mm));
      if (we > ws) wins.push([ws, we]);
      if (localMs_(y, m, dd, 0, 0) > end) break;
    }
  }
  const total = wins.reduce((n, w) => n + (w[1] - w[0]), 0);
  // No daytime left before the end: whatever is left opens at the end.
  if (!total) { const at = Math.max(end, a + 1); const r = []; for (let i = 0; i < k; i++) r.push(at); return r; }
  const res = [];
  for (let i = 0; i < k; i++) {
    let left = total * (i + 1) / k, j = 0;
    while (j < wins.length - 1 && left > wins[j][1] - wins[j][0]) { left -= wins[j][1] - wins[j][0]; j++; }
    res.push(Math.floor((wins[j][0] + left) / 60000) * 60000 || wins[j][0]);
  }
  return res;
}

// ---------- the reveal: how many cards are open for everyone in a team right now ----------

function maxLen_(T) {
  if (!T.order) return 0;
  let n = 0;
  Object.keys(T.order).forEach(k => { n = Math.max(n, T.order[k].length); });
  return n;
}

// count: how many cards each trainee of the team has open (the same for everyone; a trainee with fewer cards just finishes earlier).
function revealState_(T, t) {
  const R = T.reveal, N = maxLen_(T);
  let count = Math.min(R.base.count, N);
  const times = R.log.slice(0, count);
  const viewing = T.phase === 'viewing';
  let next = null, projection = [];
  if (viewing && R.rule.mode === 'end' && count < N) {
    const all = endMoments_(R.rule, R.base.at, N - count);
    const past = all.filter(x => x <= t);
    past.forEach(x => { count++; times.push(x); });
    projection = all.slice(past.length);
    next = projection.length ? projection[0] : null;
    return { count: count, times: times, N: N, next: next, projection: projection };
  }
  if (viewing && R.rule.auto && count < N) {
    moments_(R.rule, R.base.at, t, N - count).forEach(x => { count++; times.push(x); });
  }
  if (viewing && R.rule.auto && count < N) {
    projection = moments_(R.rule, t, t + 800 * 86400000, N - count);
    next = projection.length ? projection[0] : null;
  }
  return { count: count, times: times, N: N, next: next, projection: projection };
}

function rebase_(T, rs, t) {
  T.reveal.base = { count: rs.count, at: t };
  T.reveal.log = rs.times.slice(0, rs.count);
}

// The ids open for one trainee, in order ('L' is the letter to self).
function openFor_(T, pid, rs) {
  const ord = (T.order && T.order[pid]) || [];
  return ord.slice(0, Math.min(rs.count, ord.length));
}

function cardById_(d, id) { return d.cards.find(c => c.id === id) || null; }

// ---------- router ----------

function route_(q) {
  const a = String(q.a || '');
  if (a.indexOf('adm') === 0) return admin_(a, q);

  const d0 = load_();
  const t = String(q.t || '');
  const me0 = t ? d0.people.find(p => p.token === t && !p.removed) : null;
  if (!me0) fail_('unauthorized');

  switch (a) {
    case 'me': return view_(d0, me0);
    case 'note': return { ok: true, note: note_(d0, me0) };
    case 'push.key': {
      const V = vapid_(false) || mutateKey_();
      return { ok: true, key: V.pub };
    }
    case 'push.sub': return mutate_(d => subscribe_(d, person_(d, me0.id), q));
    case 'push.unsub': return mutate_(d => unsubscribe_(d, String(q.endpoint || '')));
    case 'push.test': return mutate_(d => {
      const n = ((push_(d).subs[me0.id]) || []).length;
      if (!n) fail_('no_subs');
      queue_(d, me0.id, 'ההתראות עובדות ✓', 'כך תדע כשנפתח קלף חדש.');
      return { ok: true };
    });
    case 'media': return media_(d0, me0, String(q.id || ''));
    case 'up': {
      if (!canWrite_(d0, me0)) fail_('closed');
      const u = storeUpload_(me0, q);
      try { return mutate_(d => registerUpload_(d, person_(d, me0.id), u)); }
      catch (err) { try { u.file.setTrashed(true); } catch (e2) { /* already gone */ } throw err; }
    }
    case 'save': return mutate_(d => saveCard_(d, person_(d, me0.id), q));
    case 'del': return mutate_(d => deleteCard_(d, person_(d, me0.id), q));
    case 'letter': return mutate_(d => saveLetter_(d, person_(d, me0.id), q));
    case 'open': return mutate_(d => markOpened_(d, person_(d, me0.id), q));
    case 'heart': return mutate_(d => heart_(d, person_(d, me0.id), q));
    default: fail_('bad_action');
  }
}

// ---------- what one person sees ----------

function mine_(d, c) {
  return {
    id: c.id, to: c.to, text: c.text, photos: c.photos || [], audio: c.audio || null, audioDur: c.audioDur || null,
    created: c.created, updated: c.updated,
    // A heart or a thank-you can only exist once the card was opened, so it is safe to show the writer.
    heart: !!c.heart, reply: c.reply || '', replied: c.replied || null
  };
}

// A trainee sees only their own team. Staff see the trainees of the teams they were given; their
// phase is 'writing' while any of those teams is writing.
function view_(d, me) {
  const t = now_();
  const tids = teamsOf_(d, me);
  const trainee = me.role === 'trainee';
  const T = trainee ? team_(d, me.team) : (tids.length === 1 ? d.teams[tids[0]] : null);
  const phases = tids.map(id => d.teams[id].phase);
  const phase = trainee ? (T ? T.phase : 'setup')
    : phases.indexOf('writing') >= 0 ? 'writing' : phases.indexOf('viewing') >= 0 ? 'viewing' : 'setup';
  const res = {
    ok: true, now: t, title: T ? (T.title || DEFAULT_TITLE) : STAFF_TITLE, phase: phase,
    team: T ? { id: T.id, name: T.name } : null,
    me: { id: me.id, name: me.name, role: me.role },
    push: { n: ((push_(d).subs[me.id]) || []).length }
  };
  if (!trainee) res.teams = tids.map(id => ({ id: id, name: d.teams[id].name, phase: d.teams[id].phase }));
  if (phase === 'setup') return res;

  const live = tids.filter(id => d.teams[id].phase !== 'setup');
  res.people = d.people.filter(p => p.role === 'trainee' && !p.removed && p.id !== me.id && live.indexOf(p.team) >= 0)
    .map(p => ({ id: p.id, name: p.name, team: p.team, open: d.teams[p.team].phase === 'writing' }));
  res.names = {};
  const name = p => { if (p) res.names[p.id] = p.name; };
  d.people.forEach(p => { if (tids.some(id => inTeam_(p, id))) name(p); });
  d.cards.forEach(c => { if (c.to === me.id) name(person_(d, c.from)); if (c.from === me.id) name(person_(d, c.to)); });
  res.written = d.cards.filter(c => c.from === me.id).map(c => mine_(d, c));

  if (!trainee) return res;
  const toMe = d.cards.filter(c => c.to === me.id && !c.hidden);

  if (phase === 'writing') {
    res.sealed = toMe.length;
    const L = d.letters[me.id];
    res.letter = { text: (L && L.text) || '', updated: (L && L.updated) || null };
    return res;
  }

  // viewing
  const rs = revealState_(T, t);
  const ord = (T.order && T.order[me.id]) || [];
  const open = openFor_(T, me.id, rs);
  const cards = [];
  open.forEach((id, i) => {
    const at = rs.times[i] || null;
    if (id === 'L') {
      const L = d.letters[me.id];
      if (L && String(L.text || '').trim()) cards.push({ id: 'L', letter: true, text: L.text, at: at, opened: L.opened || null });
      return;
    }
    const c = cardById_(d, id);
    if (!c || c.hidden) return;
    const w = person_(d, c.from);
    cards.push({
      id: c.id, from: c.from, fromName: w ? w.name : '', fromRole: w ? w.role : '',
      text: c.text, photos: c.photos || [], audio: c.audio || null, audioDur: c.audioDur || null,
      at: at, opened: c.opened || null, heart: !!c.heart, reply: c.reply || ''
    });
  });
  const sees = id => { const c = id === 'L' ? null : cardById_(d, id); return id === 'L' || !!(c && !c.hidden); };
  const rest = ord.slice(open.length).filter(sees);
  // When this trainee's next card opens. A hidden card keeps its turn but opens nothing, so skip it.
  let next = null;
  for (let i = open.length; i < ord.length; i++) {
    if (sees(ord[i])) { next = rs.projection[i - rs.count] || null; break; }
  }
  res.viewing = {
    cards: cards,
    remaining: rest.length,
    total: cards.length + rest.length,
    next: next,
    auto: !!T.reveal.rule.auto,
    started: rs.times[0] || null,
    hasLetter: ord.indexOf('L') >= 0
  };
  return res;
}

// ---------- writing ----------

// The slow part of an upload (decoding, writing the file to Drive) runs outside the lock, so many
// people adding photos at the same time don't wait in line behind each other.
function storeUpload_(me, q) {
  const kind = q.kind === 'audio' ? 'audio' : 'photo';
  const mime = String(q.mime || '').toLowerCase().split(';')[0];
  if (kind === 'photo' && !/^image\/(jpeg|png|webp|gif|heic|heif)$/.test(mime)) fail_('bad_type');
  if (kind === 'audio' && !/^(audio\/[a-z0-9.+-]+|video\/(mp4|webm|quicktime))$/.test(mime)) fail_('bad_type');
  const bytes = Utilities.base64Decode(String(q.data || ''));
  if (!bytes.length) fail_('empty');
  if (bytes.length > LIMITS.upload) fail_('too_big');
  const folder = mediaFolder_(), blob = Utilities.newBlob(bytes, mime, kind + '-' + me.id + '-' + now_());
  const f = retry_(() => folder.createFile(blob));
  return { file: f, id: f.getId(), mime: mime, kind: kind, size: bytes.length };
}

function registerUpload_(d, me, u) {
  if (!canWrite_(d, me)) fail_('closed');
  d.media[u.id] = { owner: me.id, mime: u.mime, kind: u.kind, size: u.size, created: now_() };
  return { ok: true, id: u.id };
}

function ownMedia_(d, me, id, kind) {
  const m = d.media[id];
  return !!(m && m.owner === me.id && m.kind === kind);
}

function trash_(d, ids) {
  ids.forEach(id => {
    try { DriveApp.getFileById(id).setTrashed(true); } catch (err) { /* already gone */ }
    delete d.media[id];
  });
}

// A card goes only to a trainee of one of the writer's teams, while that team is writing.
function saveCard_(d, me, q) {
  const to = person_(d, String(q.to || ''));
  if (!to || to.removed || to.role !== 'trainee' || to.id === me.id || teamsOf_(d, me).indexOf(to.team) < 0) {
    if (!canWrite_(d, me)) fail_('closed');
    fail_('bad_target');
  }
  if (d.teams[to.team].phase !== 'writing') fail_('closed');
  const text = clean_(q.text, LIMITS.text);
  const photos = (Array.isArray(q.photos) ? q.photos : []).map(String)
    .filter((id, i, a) => a.indexOf(id) === i && ownMedia_(d, me, id, 'photo')).slice(0, LIMITS.photos);
  const audio = q.audio && ownMedia_(d, me, String(q.audio), 'audio') ? String(q.audio) : null;
  if (!text && !photos.length && !audio) fail_('empty');

  const t = now_();
  let c = d.cards.find(x => x.from === me.id && x.to === to.id);
  const before = c ? (c.photos || []).concat(c.audio ? [c.audio] : []) : [];
  if (!c) {
    c = { id: newId_('c'), from: me.id, to: to.id, created: t, hidden: false, opened: null, heart: false, reply: '', replied: null };
    d.cards.push(c);
  }
  c.text = text;
  c.photos = photos;
  c.audio = audio;
  c.audioDur = audio ? Math.max(0, Math.min(3600, Number(q.audioDur) || 0)) || null : null;
  c.updated = t;
  const keep = photos.concat(audio ? [audio] : []);
  trash_(d, before.filter(id => keep.indexOf(id) < 0));
  return { ok: true, card: mine_(d, c) };
}

function deleteCard_(d, me, q) {
  const i = d.cards.findIndex(x => x.from === me.id && x.to === String(q.to || ''));
  if (i < 0) { if (!canWrite_(d, me)) fail_('closed'); return { ok: true }; }
  const c = d.cards[i], T = team_(d, cardTeam_(d, c));
  if (!T || T.phase !== 'writing') fail_('closed');
  trash_(d, (c.photos || []).concat(c.audio ? [c.audio] : []));
  d.cards.splice(i, 1);
  return { ok: true };
}

function saveLetter_(d, me, q) {
  if (me.role !== 'trainee') fail_('not_trainee');
  const T = team_(d, me.team);
  if (!T || T.phase !== 'writing') fail_('closed');
  const text = clean_(q.text, LIMITS.letter);
  if (!text) { delete d.letters[me.id]; return { ok: true, letter: { text: '', updated: null } }; }
  const t = now_();
  d.letters[me.id] = { text: text, updated: t, opened: null };
  return { ok: true, letter: { text: text, updated: t } };
}

// ---------- viewing ----------

function viewingTeam_(d, me) {
  const T = me.role === 'trainee' ? team_(d, me.team) : null;
  if (!T || T.phase !== 'viewing') fail_('closed');
  return T;
}

function markOpened_(d, me, q) {
  const T = viewingTeam_(d, me);
  const id = String(q.id || '');
  const rs = revealState_(T, now_());
  if (openFor_(T, me.id, rs).indexOf(id) < 0) fail_('not_open');
  if (id === 'L') {
    const L = d.letters[me.id];
    if (L && !L.opened) L.opened = now_();
  } else {
    const c = cardById_(d, id);
    if (c && c.to === me.id && !c.opened) c.opened = now_();
  }
  return { ok: true };
}

function heart_(d, me, q) {
  const T = viewingTeam_(d, me);
  const c = cardById_(d, String(q.id || ''));
  if (!c || c.to !== me.id || c.hidden) fail_('not_found');
  const rs = revealState_(T, now_());
  if (openFor_(T, me.id, rs).indexOf(c.id) < 0) fail_('not_open');
  if (q.heart != null) c.heart = !!q.heart;
  if (q.reply != null) { c.reply = clean_(q.reply, LIMITS.reply); c.replied = c.reply ? now_() : null; }
  return { ok: true, heart: c.heart, reply: c.reply };
}

// A file is sent only to whoever may see it: the one who uploaded it, or the trainee whose card it is on, once that card is open.
function media_(d, me, id) {
  const m = d.media[id];
  if (!m) fail_('not_found');
  let ok = m.owner === me.id;
  const T = me.role === 'trainee' ? team_(d, me.team) : null;
  if (!ok && T && T.phase === 'viewing') {
    const open = openFor_(T, me.id, revealState_(T, now_()));
    ok = d.cards.some(c => c.to === me.id && !c.hidden && open.indexOf(c.id) >= 0 && ((c.photos || []).indexOf(id) >= 0 || c.audio === id));
  }
  if (!ok) fail_('forbidden');
  return mediaOut_(id, m);
}

function mediaOut_(id, m) {
  const blob = retry_(() => DriveApp.getFileById(id).getBlob());
  return { ok: true, id: id, mime: m.mime, data: Utilities.base64Encode(blob.getBytes()) };
}

// ---------- admin ----------
//
// Two kinds of password: the owner's (d.admin), which manages every team, and one per team
// (T.admin), set by the owner for that team's commander, which manages only that team. Every
// password is different, so a password alone says who is asking.

function hashPw_(pw, salt) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + '|' + pw, Utilities.Charset.UTF_8);
  return Utilities.base64Encode(bytes);
}
function pwRec_(pw) { const salt = Utilities.getUuid(); return { salt: salt, hash: hashPw_(pw, salt) }; }
function pwIs_(rec, pw) { return !!(rec && rec.hash && hashPw_(pw, rec.salt) === rec.hash); }

function auth_(d, pw) {
  if (pwIs_(d.admin, pw)) return { sup: true };
  for (let i = 0; i < d.teamOrder.length; i++) {
    if (pwIs_(d.teams[d.teamOrder[i]].admin, pw)) return { sup: false, team: d.teamOrder[i] };
  }
  return null;
}

// A new password must not be one that already opens something else. except: 'sup' or a team id.
function newPw_(d, pw, except) {
  pw = String(pw || '');
  if (pw.length < 4) fail_('short');
  if (except !== 'sup' && pwIs_(d.admin, pw)) fail_('pw_taken');
  d.teamOrder.forEach(id => { if (id !== except && pwIs_(d.teams[id].admin, pw)) fail_('pw_taken'); });
  return pwRec_(pw);
}

function admin_(a, q) {
  if (a === 'adm.claim') {
    return mutate_(d => {
      if (d.admin) fail_('exists');
      d.admin = newPw_(d, q.pw, 'sup');
      return adminView_(d, { sup: true }, d.teamOrder[0]);
    });
  }
  const d0 = load_();
  const au = auth_(d0, String(q.pw || ''));
  if (!au) {
    if (!d0.admin) return { ok: false, error: 'no_admin' };
    Utilities.sleep(1000);                       // slows down anyone trying passwords one after another
    fail_('unauthorized');
  }
  // The team this request is about: a commander's own team; the owner picks any (the first by default).
  const tid = au.sup ? (team_(d0, String(q.team || '')) ? String(q.team) : d0.teamOrder[0]) : au.team;
  const T = d => team_(d, tid) || fail_('not_found');
  const view = d => adminView_(d, au, team_(d, tid) ? tid : d.teamOrder[0]);
  if (a.indexOf('adm.team.') === 0 && !au.sup) fail_('forbidden');

  switch (a) {
    case 'adm': return view(d0);
    case 'adm.media': {
      const id = String(q.id || ''), m = d0.media[id];
      if (!m) fail_('not_found');
      if (!au.sup && !mediaInTeam_(d0, id, m, tid)) fail_('forbidden');
      return mediaOut_(id, m);
    }
    case 'adm.phase': return mutate_(d => { setPhase_(d, T(d), String(q.phase || '')); return view(d); });
    case 'adm.rule': return mutate_(d => { setRule_(T(d), q); return view(d); });
    case 'adm.open': return mutate_(d => { openNow_(T(d)); revealNews_(d, T(d)); return view(d); });
    case 'adm.push': return mutate_(d => {
      const title = clean_(q.title, 80) || (T(d).title || DEFAULT_TITLE), body = clean_(q.body, 300);
      if (!body) fail_('empty');
      const ids = Array.isArray(q.ids) ? q.ids.map(String) : null;
      const to = (q.to === 'trainees' ? trainees_(d, tid) : members_(d, tid)).filter(p => !ids || ids.indexOf(p.id) >= 0);
      to.forEach(p => queue_(d, p.id, title, body));
      const v = view(d);
      v.sent = to.filter(p => (push_(d).subs[p.id] || []).length).length;
      return v;
    });
    case 'adm.person': return mutate_(d => { upsertPerson_(d, q, au, T(d)); return view(d); });
    case 'adm.people': return mutate_(d => {
      const role = q.role === 'staff' ? 'staff' : 'trainee';
      const have = {};
      members_(d, tid).forEach(p => { have[p.name] = true; });
      const names = String(q.names || '').split(/[\n,،]+/).map(s => clean_(s, LIMITS.name)).filter((s, i, a) => s && a.indexOf(s) === i && !have[s]).slice(0, 80);
      if (!names.length) fail_('no_name');
      names.forEach(name => upsertPerson_(d, { name: name, role: role }, au, T(d)));
      const v = view(d);
      v.added = names.length;
      return v;
    });
    case 'adm.remove': return mutate_(d => { removePerson_(d, q, au, T(d)); return view(d); });
    case 'adm.token': return mutate_(d => {
      const p = scopedPerson_(d, String(q.id || ''), au, tid);
      if (!au.sup && p.role === 'staff' && (p.teams || []).length > 1) fail_('shared');
      p.token = token_();
      return view(d);
    });
    case 'adm.hide': return mutate_(d => {
      const c = cardById_(d, String(q.id || ''));
      if (!c || cardTeam_(d, c) !== tid) fail_('not_found');
      c.hidden = !!q.hidden;
      return view(d);
    });
    case 'adm.title': return mutate_(d => { const X = T(d); X.title = clean_(q.title, LIMITS.title) || (X.name + ' נפרדים'); return view(d); });
    case 'adm.pw': return mutate_(d => {
      if (au.sup) d.admin = newPw_(d, q.next, 'sup');
      else T(d).admin = newPw_(d, q.next, tid);
      return view(d);
    });

    // the owner only: teams
    case 'adm.team.add': return mutate_(d => {
      const name = clean_(q.name, LIMITS.name);
      if (!name) fail_('no_name');
      if (d.teamOrder.some(id => d.teams[id].name === name)) fail_('exists');
      const letters = 'abcdefghijklmnopqrstuvwxyz';
      let id = '';
      for (let i = 0; i < letters.length && !id; i++) if (!team_(d, letters[i])) id = letters[i];
      if (!id) id = newId_('t');
      d.teams[id] = newTeam_(id, name, clean_(q.title, LIMITS.title), now_());
      d.teamOrder.push(id);
      return adminView_(d, au, id);
    });
    case 'adm.team.edit': return mutate_(d => {
      const X = T(d), name = clean_(q.name, LIMITS.name);
      if (name) {
        if (d.teamOrder.some(id => id !== tid && d.teams[id].name === name)) fail_('exists');
        X.name = name;
      }
      return view(d);
    });
    case 'adm.team.pw': return mutate_(d => {
      const X = T(d);
      X.admin = q.clear ? null : newPw_(d, q.next, tid);
      return view(d);
    });
    case 'adm.team.del': return mutate_(d => {
      const X = T(d);
      if (d.teamOrder.length < 2) fail_('last_team');
      // The name typed again: nothing is deleted by a slip of the finger.
      if (String(q.confirm || '') !== X.name) fail_('confirm');
      deleteTeam_(d, tid);
      return adminView_(d, au, d.teamOrder[0]);
    });
    default: fail_('bad_action');
  }
}

// A whole team goes: its trainees with their links, the cards to and from them, their letters and
// files, and its staff who write for no other team. Staff of other teams just lose this one.
function deleteTeam_(d, tid) {
  const gone = {};
  d.people.forEach(p => {
    if (p.role === 'trainee' ? p.team === tid : (p.teams || []).length === 1 && p.teams[0] === tid) gone[p.id] = true;
  });
  const files = [];
  d.cards = d.cards.filter(c => {
    if (!gone[c.to] && !gone[c.from] && cardTeam_(d, c) !== tid) return true;
    (c.photos || []).concat(c.audio ? [c.audio] : []).forEach(id => files.push(id));
    return false;
  });
  Object.keys(d.media).forEach(id => { if (gone[d.media[id].owner]) files.push(id); });
  trash_(d, files.filter((id, i, a) => a.indexOf(id) === i));
  Object.keys(gone).forEach(id => { delete d.letters[id]; });
  const P = push_(d);
  Object.keys(gone).forEach(id => { delete P.subs[id]; delete P.msg[id]; });
  d.people = d.people.filter(p => !gone[p.id]);
  d.people.forEach(p => { if (p.role === 'staff') p.teams = (p.teams || []).filter(x => x !== tid); });
  delete d.teams[tid];
  d.teamOrder = d.teamOrder.filter(id => id !== tid);
}

// Whom an admin may manage while looking at team tid: its members; the owner also any staff member.
function scopedPerson_(d, id, au, tid) {
  const p = person_(d, id);
  if (!p || !(inTeam_(p, tid) || (au.sup && p.role === 'staff'))) fail_('not_found');
  return p;
}

function mediaInTeam_(d, id, m, tid) {
  const owner = person_(d, m.owner);
  if (owner && inTeam_(owner, tid)) return true;
  return d.cards.some(c => ((c.photos || []).indexOf(id) >= 0 || c.audio === id) && cardTeam_(d, c) === tid);
}

function adminView_(d, au, tid) {
  const t = now_();
  const T = d.teams[tid];
  const rs = revealState_(T, t);
  const per = {};
  trainees_(d, tid).forEach(p => {
    const ord = ((T.order && T.order[p.id]) || []);
    const real = id => id !== '-';
    per[p.id] = { total: ord.filter(real).length, open: ord.slice(0, rs.count).filter(real).length };
  });
  const letters = {};
  d.people.forEach(p => {
    const L = d.letters[p.id];
    // The letter to self is private: the admin sees only that it exists.
    if (p.role === 'trainee' && p.team === tid && L && String(L.text || '').trim()) letters[p.id] = { has: true, updated: L.updated || null, opened: L.opened || null };
  });
  const cards = d.cards.filter(c => cardTeam_(d, c) === tid);
  const people = d.people.filter(p => inTeam_(p, tid) || (au.sup && p.role === 'staff'));
  const names = {};
  cards.forEach(c => { const w = person_(d, c.from); if (w) names[w.id] = w.name; });
  let folderUrl = '';
  if (au.sup) { try { folderUrl = rootFolder_().getUrl(); } catch (err) { /* no url */ } }
  const subs = push_(d).subs;
  return {
    ok: true, now: t, title: T.title || DEFAULT_TITLE, phase: T.phase,
    scope: { sup: !!au.sup, team: tid },
    caps: ['end', 'remind'],                    // what this version of the server can do (the site asks)
    teams: (au.sup ? d.teamOrder : [tid]).map(id => {
      const X = d.teams[id];
      return { id: id, name: X.name, title: X.title, phase: X.phase, pw: !!X.admin, n: trainees_(d, id).length };
    }),
    people: people.map(p => ({
      id: p.id, name: p.name, role: p.role, token: p.token, removed: !!p.removed,
      team: p.role === 'trainee' ? p.team : null, teams: p.role === 'staff' ? (p.teams || []) : null
    })),
    names: names,
    cards: cards.map(c => ({
      id: c.id, from: c.from, to: c.to, text: c.text, photos: c.photos || [], audio: c.audio || null, audioDur: c.audioDur || null,
      created: c.created, updated: c.updated, hidden: !!c.hidden, opened: c.opened || null, heart: !!c.heart, reply: c.reply || ''
    })),
    letters: letters,
    order: T.order || null,
    reveal: { count: rs.count, N: rs.N, times: rs.times, next: rs.next, projection: rs.projection, rule: T.reveal.rule, per: per },
    push: { on: Object.keys(subs).filter(k => subs[k].length && people.some(p => p.id === k)), ready: !!EC_ },
    folderUrl: folderUrl
  };
}

function setPhase_(d, T, phase) {
  if (PHASES.indexOf(phase) < 0) fail_('bad_phase');
  if (phase === T.phase) return;
  const t = now_();
  if (T.phase === 'viewing') {
    const rs = revealState_(T, t);
    if (rs.count > 0) fail_('started', 'כבר נפתחו קלפים, אי אפשר לחזור אחורה');
    T.order = null;
  }
  if (phase === 'viewing') {
    // Everyone opens on the same rounds. Whoever got fewer cards gets them spread over the rounds
    // ('-' is a round with nothing for that trainee), and the letter to self opens last, for everyone together.
    const tr = trainees_(d, T.id), got = {};
    tr.forEach(p => { got[p.id] = shuffle_(d.cards.filter(c => c.to === p.id && !c.hidden).map(c => c.id)); });
    const anyLetter = tr.some(p => hasLetter_(d, p.id));
    const slots = tr.reduce((n, p) => Math.max(n, got[p.id].length), 0);
    const o = {};
    tr.forEach(p => {
      const k = got[p.id].length, ids = [];
      for (let i = 0; i < slots; i++) ids.push('-');
      got[p.id].forEach((id, i) => { ids[Math.floor(i * slots / k)] = id; });
      if (anyLetter) ids.push(hasLetter_(d, p.id) ? 'L' : '-');
      while (ids.length && ids[ids.length - 1] === '-') ids.pop();
      o[p.id] = ids;
    });
    T.order = o;
    T.reveal.base = { count: 0, at: t };
    T.reveal.log = [];
  }
  T.phase = phase;
  T.notified = 0;
  if (phase === 'writing') {
    members_(d, T.id).forEach(p => queue_(d, p.id, 'הכתיבה נפתחה ✍️',
      p.role === 'staff' ? 'אפשר לכתוב עכשיו קלף לכל חניך ב' + T.name + '.' : 'אפשר לכתוב עכשיו קלף לכל אחד מהצוות.'));
  }
  if (phase === 'viewing') {
    const rs = revealState_(T, t), at = rs.next ? ' הראשון ייפתח ' + whenHe_(rs.next) + '.' : '';
    trainees_(d, T.id).forEach(p => { if (((T.order || {})[p.id] || []).length) queue_(d, p.id, 'הכתיבה נסגרה 🔒', 'הקלפים שלך חתומים ומחכים.' + at); });
  }
}

function hm_(tm) { return (tm.hh < 10 ? '0' : '') + tm.hh + ':' + (tm.mm < 10 ? '0' : '') + tm.mm; }

// Two ways to open: every chosen day at one hour (mode 'daily'), or spread over daytime hours until
// an end date (mode 'end'). Each keeps the other's settings, so switching back finds them as they were.
function setRule_(T, q) {
  const t = now_();
  const rs = revealState_(T, t);
  const old = T.reveal.rule || {};
  const rule = { auto: !!q.auto, mode: 'daily', time: old.time || '20:00', days: old.days || [0, 1, 2, 3, 4, 5, 6], end: old.end || null, from: old.from || '08:00', to: old.to || '22:00' };
  if (q.mode === 'end') {
    const end = Number(q.end), f = parseTime_(q.from), to = parseTime_(q.to);
    if (!end || !isFinite(end) || !f || !to || f.hh * 60 + f.mm >= to.hh * 60 + to.mm) fail_('bad_time');
    rule.mode = 'end'; rule.auto = true; rule.end = end; rule.from = hm_(f); rule.to = hm_(to);
  } else {
    const tm = parseTime_(q.time);
    if (!tm) fail_('bad_time');
    rule.time = hm_(tm);
    rule.days = (Array.isArray(q.days) ? q.days : []).map(Number).filter((x, i, a) => x >= 0 && x <= 6 && a.indexOf(x) === i).sort();
  }
  rebase_(T, rs, t);
  T.reveal.rule = rule;
}

function openNow_(T) {
  if (T.phase !== 'viewing') fail_('closed');
  const t = now_();
  const rs = revealState_(T, t);
  if (rs.count >= rs.N) fail_('done', 'כל הקלפים כבר נפתחו');
  rs.count += 1;
  rs.times = rs.times.concat([t]);
  rebase_(T, rs, t);
}

// The owner may give a staff member any teams (q.teams); a commander's new staff belong to their team.
function staffTeams_(d, q, au, T) {
  if (!au.sup || !Array.isArray(q.teams)) return null;
  return q.teams.map(String).filter((x, i, a) => team_(d, x) && a.indexOf(x) === i);
}

function upsertPerson_(d, q, au, T) {
  const name = clean_(q.name, LIMITS.name);
  if (!name) fail_('no_name');
  const role = q.role === 'staff' ? 'staff' : 'trainee';
  const given = staffTeams_(d, q, au, T);
  if (q.id) {
    const p = scopedPerson_(d, String(q.id), au, T.id);
    if (p.role !== role) {
      const from = p.role === 'trainee' ? team_(d, p.team) : null;
      if ((from && from.phase === 'viewing') || (role === 'trainee' && T.phase === 'viewing')) fail_('started', 'אי אפשר לשנות תפקיד בשלב הפתיחה');
      if (p.role === 'staff' && !au.sup && (p.teams || []).some(x => x !== T.id)) fail_('shared');
      if (role === 'trainee') { p.team = T.id; delete p.teams; }
      else { p.teams = [p.team || T.id]; delete p.team; }
    }
    p.name = name;
    p.role = role;
    if (role === 'staff' && given) p.teams = given;
    return p;
  }
  if (T.phase === 'viewing' && role === 'trainee') fail_('started', 'אי אפשר להוסיף חניך בשלב הפתיחה');
  let n = d.people.length + 1;
  while (person_(d, 'p' + n)) n++;
  const p = { id: 'p' + n, name: name, role: role, token: token_(), created: now_() };
  if (role === 'trainee') p.team = T.id;
  else p.teams = given && given.length ? given : [T.id];
  d.people.push(p);
  return p;
}

// A commander who removes a staff member who also writes for other teams only takes them off this team.
function removePerson_(d, q, au, T) {
  const p = scopedPerson_(d, String(q.id || ''), au, T.id);
  if (T.phase === 'viewing' && p.role === 'trainee' && !q.restore) fail_('started', 'אי אפשר להסיר חניך בשלב הפתיחה');
  if (p.role === 'staff' && !au.sup && (p.teams || []).length > 1) {
    if (!q.restore) p.teams = p.teams.filter(x => x !== T.id);
    return;
  }
  p.removed = !q.restore;
}

// ---------- notifications (Web Push) ----------
//
// A phone that turns notifications on gives us its push address. To notify it we send that address
// an empty message signed with our key (VAPID, RFC 8292); the phone then asks us (action 'note')
// what to show. Empty messages need no encryption, which Apps Script can't do; the signature is
// ECDSA P-256, done here with BigInt.

let OUT_ = [];
const PUSH_HOSTS = /^https:\/\/([a-z0-9-]+\.)*(push\.apple\.com|fcm\.googleapis\.com|android\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)(:\d+)?\//i;

function push_(d) {
  if (!d.push) d.push = { subs: {}, msg: {} };
  d.push.subs = d.push.subs || {};
  d.push.msg = d.push.msg || {};
  return d.push;
}

// What a phone shows for the push it just got: the latest message for that person.
function note_(d, me) {
  const m = push_(d).msg[me.id];
  if (m && now_() - m.at < 3 * 86400000) return { title: m.title, body: m.body };
  const T = me.role === 'trainee' ? team_(d, me.team) : null;
  return { title: T ? (T.title || DEFAULT_TITLE) : STAFF_TITLE, body: 'יש משהו חדש בשבילך.' };
}

function queue_(d, pid, title, body) {
  const P = push_(d);
  P.msg[pid] = { title: title, body: body, at: now_() };
  (P.subs[pid] || []).forEach(s => OUT_.push(s.e));
}

function subscribe_(d, me, q) {
  const e = String((q.sub && q.sub.endpoint) || q.endpoint || '');
  if (!PUSH_HOSTS.test(e) || e.length > 1000) fail_('bad_endpoint');
  const P = push_(d);
  Object.keys(P.subs).forEach(k => { P.subs[k] = P.subs[k].filter(s => s.e !== e); });   // a phone belongs to one person
  const list = (P.subs[me.id] = P.subs[me.id] || []);
  list.push({ e: e, at: now_() });
  while (list.length > 5) list.shift();
  const site = String(q.site || '');
  if (/^https:\/\/[^\s]{4,200}$/.test(site)) P.site = site;
  try { ensureTrigger_(); } catch (err) { /* setupNotifications() does it from the editor */ }
  return { ok: true, n: list.length };
}

function unsubscribe_(d, e) {
  const P = push_(d);
  Object.keys(P.subs).forEach(k => { P.subs[k] = P.subs[k].filter(s => s.e !== e); if (!P.subs[k].length) delete P.subs[k]; });
  return { ok: true };
}

// New cards in a team since its last notification: tell each trainee who got one.
function revealNews_(d, T) {
  if (T.phase !== 'viewing') return;
  const rs = revealState_(T, now_());
  const was = Math.min(T.notified || 0, rs.count);
  if (rs.count > was) {
    const sees = (pid, id) => id === 'L' ? hasLetter_(d, pid) : !!(cardById_(d, id) && !cardById_(d, id).hidden);
    trainees_(d, T.id).forEach(p => {
      const ord = (T.order && T.order[p.id]) || [];
      const fresh = ord.slice(was, Math.min(rs.count, ord.length)).filter(id => sees(p.id, id));
      if (!fresh.length) return;
      const left = ord.slice(rs.count).filter(id => sees(p.id, id)).length;
      if (fresh.length === 1 && fresh[0] === 'L') queue_(d, p.id, 'המכתב שכתבת לעצמך נפתח ✉️', 'לחיצה לפתיחה.');
      else queue_(d, p.id, fresh.length > 1 ? fresh.length + ' קלפים חדשים מחכים לך 🎴' : 'קלף חדש מחכה לך 🎴',
        left ? (left === 1 ? 'עוד קלף אחד בדרך. ' : 'עוד ' + left + ' בדרך. ') + 'לחיצה לפתיחה.' : 'זה האחרון. לחיצה לפתיחה.');
    });
  }
  T.notified = rs.count;
}

// Runs every few minutes (a time trigger): notices the cards that opened on schedule, in every team.
function pushTick() {
  OUT_ = [];
  const d0 = load_(), t = now_();
  const due = d0.teamOrder.filter(id => {
    const T = d0.teams[id];
    return T.phase === 'viewing' && revealState_(T, t).count !== (T.notified || 0);
  });
  if (!due.length) return;
  mutate_(d => { due.forEach(id => { if (team_(d, id)) revealNews_(d, d.teams[id]); }); });
  flush_();
}

function ensureTrigger_() {
  if (ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'pushTick')) return;
  ScriptApp.newTrigger('pushTick').timeBased().everyMinutes(5).create();
}

function whenHe_(ms) {
  const day = localDay_(ms), hm = Utilities.formatDate(new Date(ms), TZ, 'HH:mm');
  if (day === localDay_(now_())) return 'היום ב־' + hm;
  if (day === localDay_(now_() + 86400000)) return 'מחר ב־' + hm;
  return 'ב־' + Utilities.formatDate(new Date(ms), TZ, 'd.M') + ' ב־' + hm;
}

// Send what was queued. Addresses the push service says are gone (404/410) are forgotten.
function flush_() {
  const list = OUT_.filter((e, i, a) => a.indexOf(e) === i);
  OUT_ = [];
  if (!list.length || !EC_) return 0;
  let V;
  try { V = vapid_(false); } catch (err) { return 0; }
  if (!V) return 0;
  const site = (function () { try { const d = load_(); return (d.push && d.push.site) || ''; } catch (err) { return ''; } })();
  const jwt = {};
  const reqs = list.map(e => {
    const aud = e.match(/^https:\/\/[^/]+/)[0];
    if (!jwt[aud]) jwt[aud] = vapidJwt_(aud, site, V);
    return { url: e, method: 'post', payload: '', muteHttpExceptions: true, followRedirects: false,
      headers: { Authorization: 'vapid t=' + jwt[aud] + ', k=' + V.pub, TTL: '86400', Urgency: 'high' } };
  });
  let res = [];
  try { res = UrlFetchApp.fetchAll(reqs); } catch (err) { Logger.log('push failed: ' + err); return 0; }
  const gone = [];
  let ok = 0;
  res.forEach((r, i) => {
    const c = r.getResponseCode();
    if (c >= 200 && c < 300) ok++;
    else if (c === 404 || c === 410) gone.push(list[i]);
    else Logger.log('push ' + c + ' ' + list[i].slice(0, 60) + ': ' + String(r.getContentText()).slice(0, 200));
  });
  if (gone.length) { try { mutate_(d => { gone.forEach(e => unsubscribe_(d, e)); }); } catch (err) { /* next time */ } }
  return ok;
}

// The signing key, made once and kept in Script Properties (never in the data file).
function vapid_(make) {
  const p = props_(), D = p.getProperty('VAPID_D'), pub = p.getProperty('VAPID_PUB');
  if (D && pub) return { d: D, pub: pub };
  if (!make || !EC_) return null;
  const d = EC_.randScalar(), P = EC_.mul(d, EC_.G);
  const v = { d: EC_.hex(d), pub: b64u_([4].concat(EC_.bytes(P[0]), EC_.bytes(P[1]))) };
  p.setProperty('VAPID_D', v.d);
  p.setProperty('VAPID_PUB', v.pub);
  return v;
}
// Made under the lock, so two phones asking at once get the same key.
function mutateKey_() {
  if (!EC_) fail_('no_push');
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) fail_('busy');
  try { return vapid_(true); } finally { lock.releaseLock(); }
}

function b64u_(bytes) { return Utilities.base64EncodeWebSafe(bytes).replace(/=+$/, ''); }

function vapidJwt_(aud, site, V) {
  const enc = o => Utilities.base64EncodeWebSafe(JSON.stringify(o), Utilities.Charset.UTF_8).replace(/=+$/, '');
  const head = enc({ typ: 'JWT', alg: 'ES256' }) + '.' + enc({ aud: aud, exp: Math.floor(now_() / 1000) + 12 * 3600, sub: site || 'https://github.com/' });
  const h = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, head, Utilities.Charset.UTF_8);
  return head + '.' + b64u_(EC_.sign(h, EC_.big(V.d)));
}

// ECDSA on the P-256 curve. No BigInt literals, so the file still loads where BigInt is missing.
const EC_ = (function () {
  if (typeof BigInt !== 'function') return null;
  const B = BigInt, Z = B(0), O = B(1), T2 = B(2), T3 = B(3);
  const p = B('0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff');
  const n = B('0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551');
  const G = [B('0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296'),
    B('0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5')];
  const mod = (a, m) => { const r = a % m; return r < Z ? r + m : r; };
  function inv(a, m) {
    let r0 = mod(a, m), r1 = m, s0 = O, s1 = Z;
    while (r1 !== Z) { const q = r0 / r1; let t = r0 - q * r1; r0 = r1; r1 = t; t = s0 - q * s1; s0 = s1; s1 = t; }
    return mod(s0, m);
  }
  function dbl(P) {
    if (!P || P[1] === Z) return null;
    const l = mod((T3 * P[0] * P[0] - T3) * inv(T2 * P[1], p), p);
    const x = mod(l * l - T2 * P[0], p);
    return [x, mod(l * (P[0] - x) - P[1], p)];
  }
  function add(P, Q) {
    if (!P) return Q;
    if (!Q) return P;
    if (P[0] === Q[0]) return mod(P[1] + Q[1], p) === Z ? null : dbl(P);
    const l = mod((Q[1] - P[1]) * inv(Q[0] - P[0], p), p);
    const x = mod(l * l - P[0] - Q[0], p);
    return [x, mod(l * (P[0] - x) - P[1], p)];
  }
  function mul(k, P) {
    let R = null, A = P;
    while (k > Z) { if (k & O) R = add(R, A); A = dbl(A); k = k >> O; }
    return R;
  }
  const hex = x => x.toString(16).padStart(64, '0');
  const big = h => B('0x' + h);
  const fromBytes = a => big(a.map(b => ((b & 255) + 256).toString(16).slice(1)).join(''));
  const bytes = x => hex(x).match(/../g).map(h => { const v = parseInt(h, 16); return v > 127 ? v - 256 : v; });
  // 32 random bytes from Java's secure random (inside getUuid), hashed together.
  function randScalar() {
    for (;;) {
      const seed = [Utilities.getUuid(), Utilities.getUuid(), Utilities.getUuid(), Date.now(), Math.random()].join('|');
      const k = fromBytes(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, seed, Utilities.Charset.UTF_8));
      if (k > Z && k < n) return k;
    }
  }
  function sign(hash, d) {
    const z = fromBytes(hash);
    for (;;) {
      const k = randScalar(), R = mul(k, G), r = mod(R[0], n);
      if (r === Z) continue;
      const s = mod(inv(k, n) * (z + r * d), n);
      if (s === Z) continue;
      return bytes(r).concat(bytes(s));
    }
  }
  return { G: G, mul: mul, sign: sign, randScalar: randScalar, hex: hex, big: big, bytes: bytes };
})();
