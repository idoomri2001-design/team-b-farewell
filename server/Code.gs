/**
 * צוות ב׳ נפרדים: השרת (Google Apps Script).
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
const SEED = ['רותם', 'נדב', 'שקד', 'עמית', 'יואב', 'אלון', 'הראל', 'גלעד', 'טליה', 'עידן', 'עומר', 'אסף', 'דורון', 'ליאור', 'יונתן כהן', 'מתן לוי'];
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

function fresh_() {
  const t = now_();
  return {
    v: 1,
    title: DEFAULT_TITLE,
    phase: 'setup',
    admin: null,
    people: SEED.map((name, i) => ({ id: 'p' + (i + 1), name: name, role: 'trainee', token: token_(), created: t })),
    cards: [],
    letters: {},
    media: {},
    order: null,
    reveal: { base: { count: 0, at: t }, log: [], rule: { auto: true, time: '20:00', days: [0, 1, 2, 3, 4, 5, 6] } },
    created: t,
    updated: t
  };
}

function migrate_(d) {
  d.people = d.people || [];
  d.cards = d.cards || [];
  d.letters = d.letters || {};
  d.media = d.media || {};
  d.reveal = d.reveal || { base: { count: 0, at: now_() }, log: [], rule: { auto: true, time: '20:00', days: [0, 1, 2, 3, 4, 5, 6] } };
  if (PHASES.indexOf(d.phase) < 0) d.phase = 'setup';
  return d;
}

// ---------- small helpers ----------

function token_() { return Utilities.getUuid().replace(/-/g, '').slice(0, 16); }
function newId_(prefix) { return prefix + Utilities.getUuid().replace(/-/g, '').slice(0, 12); }

function clean_(s, max) {
  return String(s == null ? '' : s).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, max);
}

function person_(d, id) { return d.people.find(p => p.id === id) || null; }
function trainees_(d) { return d.people.filter(p => p.role === 'trainee' && !p.removed); }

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

// ---------- the reveal: how many cards are open for everyone right now ----------

function maxLen_(d) {
  if (!d.order) return 0;
  let n = 0;
  Object.keys(d.order).forEach(k => { n = Math.max(n, d.order[k].length); });
  return n;
}

// count: how many cards each trainee has open (the same for everyone; a trainee with fewer cards just finishes earlier).
function revealState_(d, t) {
  const R = d.reveal, N = maxLen_(d);
  let count = Math.min(R.base.count, N);
  const times = R.log.slice(0, count);
  const viewing = d.phase === 'viewing';
  if (viewing && R.rule.auto && count < N) {
    moments_(R.rule, R.base.at, t, N - count).forEach(x => { count++; times.push(x); });
  }
  let next = null, projection = [];
  if (viewing && R.rule.auto && count < N) {
    projection = moments_(R.rule, t, t + 800 * 86400000, N - count);
    next = projection.length ? projection[0] : null;
  }
  return { count: count, times: times, N: N, next: next, projection: projection };
}

function rebase_(d, rs, t) {
  d.reveal.base = { count: rs.count, at: t };
  d.reveal.log = rs.times.slice(0, rs.count);
}

// The ids open for one trainee, in order ('L' is the letter to self).
function openFor_(d, pid, rs) {
  const ord = (d.order && d.order[pid]) || [];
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
      if (d0.phase !== 'writing') fail_('closed');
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

function view_(d, me) {
  const t = now_();
  const res = {
    ok: true, now: t, title: d.title || DEFAULT_TITLE, phase: d.phase,
    me: { id: me.id, name: me.name, role: me.role },
    push: { n: ((push_(d).subs[me.id]) || []).length }
  };
  if (d.phase === 'setup') return res;

  res.people = trainees_(d).filter(p => p.id !== me.id).map(p => ({ id: p.id, name: p.name }));
  res.names = {};
  d.people.forEach(p => { res.names[p.id] = p.name; });
  res.written = d.cards.filter(c => c.from === me.id).map(c => mine_(d, c));

  const toMe = d.cards.filter(c => c.to === me.id && !c.hidden);

  if (d.phase === 'writing') {
    if (me.role === 'trainee') {
      res.sealed = toMe.length;
      const L = d.letters[me.id];
      res.letter = { text: (L && L.text) || '', updated: (L && L.updated) || null };
    }
    return res;
  }

  // viewing
  if (me.role !== 'trainee') return res;
  const rs = revealState_(d, t);
  const ord = (d.order && d.order[me.id]) || [];
  const open = openFor_(d, me.id, rs);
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
    auto: !!d.reveal.rule.auto,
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
  if (d.phase !== 'writing') fail_('closed');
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

function saveCard_(d, me, q) {
  if (d.phase !== 'writing') fail_('closed');
  const to = person_(d, String(q.to || ''));
  if (!to || to.removed || to.role !== 'trainee' || to.id === me.id) fail_('bad_target');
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
  if (d.phase !== 'writing') fail_('closed');
  const i = d.cards.findIndex(x => x.from === me.id && x.to === String(q.to || ''));
  if (i < 0) return { ok: true };
  const c = d.cards[i];
  trash_(d, (c.photos || []).concat(c.audio ? [c.audio] : []));
  d.cards.splice(i, 1);
  return { ok: true };
}

function saveLetter_(d, me, q) {
  if (d.phase !== 'writing') fail_('closed');
  if (me.role !== 'trainee') fail_('not_trainee');
  const text = clean_(q.text, LIMITS.letter);
  if (!text) { delete d.letters[me.id]; return { ok: true, letter: { text: '', updated: null } }; }
  const t = now_();
  d.letters[me.id] = { text: text, updated: t, opened: null };
  return { ok: true, letter: { text: text, updated: t } };
}

// ---------- viewing ----------

function markOpened_(d, me, q) {
  if (d.phase !== 'viewing') fail_('closed');
  const id = String(q.id || '');
  const rs = revealState_(d, now_());
  if (openFor_(d, me.id, rs).indexOf(id) < 0) fail_('not_open');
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
  if (d.phase !== 'viewing') fail_('closed');
  const c = cardById_(d, String(q.id || ''));
  if (!c || c.to !== me.id || c.hidden) fail_('not_found');
  const rs = revealState_(d, now_());
  if (openFor_(d, me.id, rs).indexOf(c.id) < 0) fail_('not_open');
  if (q.heart != null) c.heart = !!q.heart;
  if (q.reply != null) { c.reply = clean_(q.reply, LIMITS.reply); c.replied = c.reply ? now_() : null; }
  return { ok: true, heart: c.heart, reply: c.reply };
}

// A file is sent only to whoever may see it: the one who uploaded it, or the trainee whose card it is on, once that card is open.
function media_(d, me, id) {
  const m = d.media[id];
  if (!m) fail_('not_found');
  let ok = m.owner === me.id;
  if (!ok && d.phase === 'viewing' && me.role === 'trainee') {
    const open = openFor_(d, me.id, revealState_(d, now_()));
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

function hashPw_(pw, salt) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + '|' + pw, Utilities.Charset.UTF_8);
  return Utilities.base64Encode(bytes);
}

function admin_(a, q) {
  if (a === 'adm.claim') {
    return mutate_(d => {
      if (d.admin) fail_('exists');
      const pw = String(q.pw || '');
      if (pw.length < 4) fail_('short');
      const salt = Utilities.getUuid();
      d.admin = { salt: salt, hash: hashPw_(pw, salt) };
      return adminView_(d);
    });
  }
  const d0 = load_();
  if (!d0.admin) return { ok: false, error: 'no_admin' };
  if (hashPw_(String(q.pw || ''), d0.admin.salt) !== d0.admin.hash) {
    Utilities.sleep(1000);                       // slows down anyone trying passwords one after another
    fail_('unauthorized');
  }

  switch (a) {
    case 'adm': return adminView_(d0);
    case 'adm.media': {
      const id = String(q.id || ''), m = d0.media[id];
      if (!m) fail_('not_found');
      return mediaOut_(id, m);
    }
    case 'adm.phase': return mutate_(d => { setPhase_(d, String(q.phase || '')); return adminView_(d); });
    case 'adm.rule': return mutate_(d => { setRule_(d, q); return adminView_(d); });
    case 'adm.open': return mutate_(d => { openNow_(d); revealNews_(d); return adminView_(d); });
    case 'adm.push': return mutate_(d => {
      const title = clean_(q.title, 80) || (d.title || DEFAULT_TITLE), body = clean_(q.body, 300);
      if (!body) fail_('empty');
      const to = q.to === 'trainees' ? trainees_(d) : d.people.filter(p => !p.removed);
      to.forEach(p => queue_(d, p.id, title, body));
      const v = adminView_(d);
      v.sent = to.filter(p => (push_(d).subs[p.id] || []).length).length;
      return v;
    });
    case 'adm.person': return mutate_(d => { upsertPerson_(d, q); return adminView_(d); });
    case 'adm.remove': return mutate_(d => { removePerson_(d, q); return adminView_(d); });
    case 'adm.token': return mutate_(d => { const p = person_(d, String(q.id || '')); if (!p) fail_('not_found'); p.token = token_(); return adminView_(d); });
    case 'adm.hide': return mutate_(d => { const c = cardById_(d, String(q.id || '')); if (!c) fail_('not_found'); c.hidden = !!q.hidden; return adminView_(d); });
    case 'adm.title': return mutate_(d => { d.title = clean_(q.title, LIMITS.title) || DEFAULT_TITLE; return adminView_(d); });
    case 'adm.pw': return mutate_(d => {
      const pw = String(q.next || '');
      if (pw.length < 4) fail_('short');
      const salt = Utilities.getUuid();
      d.admin = { salt: salt, hash: hashPw_(pw, salt) };
      return adminView_(d);
    });
    default: fail_('bad_action');
  }
}

function adminView_(d) {
  const t = now_();
  const rs = revealState_(d, t);
  const per = {};
  trainees_(d).forEach(p => {
    const ord = (d.order && d.order[p.id]) || [];
    per[p.id] = { total: ord.length, open: Math.min(rs.count, ord.length) };
  });
  const letters = {};
  Object.keys(d.letters).forEach(k => {
    const L = d.letters[k];
    // The letter to self is private: the admin sees only that it exists.
    if (L && String(L.text || '').trim()) letters[k] = { has: true, updated: L.updated || null, opened: L.opened || null };
  });
  let folderUrl = '';
  try { folderUrl = rootFolder_().getUrl(); } catch (err) { /* no url */ }
  return {
    ok: true, now: t, title: d.title || DEFAULT_TITLE, phase: d.phase,
    people: d.people.map(p => ({ id: p.id, name: p.name, role: p.role, token: p.token, removed: !!p.removed })),
    cards: d.cards.map(c => ({
      id: c.id, from: c.from, to: c.to, text: c.text, photos: c.photos || [], audio: c.audio || null, audioDur: c.audioDur || null,
      created: c.created, updated: c.updated, hidden: !!c.hidden, opened: c.opened || null, heart: !!c.heart, reply: c.reply || ''
    })),
    letters: letters,
    order: d.order || null,
    reveal: { count: rs.count, N: rs.N, times: rs.times, next: rs.next, projection: rs.projection, rule: d.reveal.rule, per: per },
    push: { on: Object.keys(push_(d).subs).filter(k => push_(d).subs[k].length), ready: !!EC_ },
    folderUrl: folderUrl
  };
}

function setPhase_(d, phase) {
  if (PHASES.indexOf(phase) < 0) fail_('bad_phase');
  if (phase === d.phase) return;
  const t = now_();
  if (d.phase === 'viewing') {
    const rs = revealState_(d, t);
    if (rs.count > 0) fail_('started', 'כבר נפתחו קלפים, אי אפשר לחזור אחורה');
    d.order = null;
  }
  if (phase === 'viewing') {
    const o = {};
    trainees_(d).forEach(p => {
      const ids = shuffle_(d.cards.filter(c => c.to === p.id && !c.hidden).map(c => c.id));
      if (hasLetter_(d, p.id)) ids.push('L');
      o[p.id] = ids;
    });
    d.order = o;
    d.reveal.base = { count: 0, at: t };
    d.reveal.log = [];
  }
  d.phase = phase;
  push_(d).notified = 0;
  if (phase === 'writing') {
    d.people.filter(p => !p.removed).forEach(p => queue_(d, p.id, 'הכתיבה נפתחה ✍️', 'אפשר לכתוב עכשיו קלף לכל אחד מהצוות.'));
  }
  if (phase === 'viewing') {
    const rs = revealState_(d, t), at = rs.next ? ' הראשון ייפתח ' + whenHe_(rs.next) + '.' : '';
    trainees_(d).forEach(p => { if (((d.order || {})[p.id] || []).length) queue_(d, p.id, 'הכתיבה נסגרה 🔒', 'הקלפים שלך חתומים ומחכים.' + at); });
  }
}

function setRule_(d, q) {
  const t = now_();
  const rs = revealState_(d, t);
  const tm = parseTime_(q.time);
  const days = (Array.isArray(q.days) ? q.days : []).map(Number).filter((x, i, a) => x >= 0 && x <= 6 && a.indexOf(x) === i).sort();
  if (!tm) fail_('bad_time');
  rebase_(d, rs, t);
  d.reveal.rule = { auto: !!q.auto, time: (tm.hh < 10 ? '0' : '') + tm.hh + ':' + (tm.mm < 10 ? '0' : '') + tm.mm, days: days };
}

function openNow_(d) {
  if (d.phase !== 'viewing') fail_('closed');
  const t = now_();
  const rs = revealState_(d, t);
  if (rs.count >= rs.N) fail_('done', 'כל הקלפים כבר נפתחו');
  rs.count += 1;
  rs.times = rs.times.concat([t]);
  rebase_(d, rs, t);
}

function upsertPerson_(d, q) {
  const name = clean_(q.name, LIMITS.name);
  if (!name) fail_('no_name');
  const role = q.role === 'staff' ? 'staff' : 'trainee';
  if (q.id) {
    const p = person_(d, String(q.id));
    if (!p) fail_('not_found');
    if (p.role !== role && d.phase === 'viewing') fail_('started', 'אי אפשר לשנות תפקיד בשלב הפתיחה');
    p.name = name;
    p.role = role;
    return p;
  }
  if (d.phase === 'viewing' && role === 'trainee') fail_('started', 'אי אפשר להוסיף חניך בשלב הפתיחה');
  let n = d.people.length + 1;
  while (person_(d, 'p' + n)) n++;
  const p = { id: 'p' + n, name: name, role: role, token: token_(), created: now_() };
  d.people.push(p);
  return p;
}

function removePerson_(d, q) {
  const p = person_(d, String(q.id || ''));
  if (!p) fail_('not_found');
  if (d.phase === 'viewing' && p.role === 'trainee' && !q.restore) fail_('started', 'אי אפשר להסיר חניך בשלב הפתיחה');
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
  if (!d.push) d.push = { subs: {}, msg: {}, notified: 0 };
  d.push.subs = d.push.subs || {};
  d.push.msg = d.push.msg || {};
  return d.push;
}

// What a phone shows for the push it just got: the latest message for that person.
function note_(d, me) {
  const m = push_(d).msg[me.id];
  if (m && now_() - m.at < 3 * 86400000) return { title: m.title, body: m.body };
  return { title: d.title || DEFAULT_TITLE, body: 'יש משהו חדש בשבילך.' };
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

// New cards since the last notification: tell each trainee who got one.
function revealNews_(d) {
  if (d.phase !== 'viewing') return;
  const P = push_(d), rs = revealState_(d, now_());
  const was = Math.min(P.notified || 0, rs.count);
  if (rs.count > was) {
    const sees = (pid, id) => id === 'L' ? hasLetter_(d, pid) : !!(cardById_(d, id) && !cardById_(d, id).hidden);
    trainees_(d).forEach(p => {
      const ord = (d.order && d.order[p.id]) || [];
      const fresh = ord.slice(was, Math.min(rs.count, ord.length)).filter(id => sees(p.id, id));
      if (!fresh.length) return;
      const left = ord.slice(rs.count).filter(id => sees(p.id, id)).length;
      if (fresh.length === 1 && fresh[0] === 'L') queue_(d, p.id, 'המכתב שכתבת לעצמך נפתח ✉️', 'לחיצה לפתיחה.');
      else queue_(d, p.id, fresh.length > 1 ? fresh.length + ' קלפים חדשים מחכים לך 🎴' : 'קלף חדש מחכה לך 🎴',
        left ? (left === 1 ? 'עוד קלף אחד בדרך. ' : 'עוד ' + left + ' בדרך. ') + 'לחיצה לפתיחה.' : 'זה האחרון. לחיצה לפתיחה.');
    });
  }
  P.notified = rs.count;
}

// Runs every few minutes (a time trigger): notices the cards that opened on schedule.
function pushTick() {
  OUT_ = [];
  const d0 = load_();
  if (d0.phase !== 'viewing') return;
  if (revealState_(d0, now_()).count === ((d0.push && d0.push.notified) || 0)) return;
  mutate_(d => revealNews_(d));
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
