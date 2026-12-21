// A small stand-in for the Google Apps Script services that server/Code.gs uses,
// so the server can run and be tested in Node. Not used by the live site.
const vm = require('vm');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const toBytes = buf => Array.from(buf, b => (b > 127 ? b - 256 : b)); // Java bytes are signed
const fromBytes = arr => Buffer.from(arr.map(b => b & 255));

function formatDate(date, tz, pattern) {
  const d = new Date(date);
  const parts = {};
  new Intl.DateTimeFormat('en-US', {
    timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'short', timeZoneName: 'longOffset'
  }).formatToParts(d).forEach(p => { parts[p.type] = p.value; });
  const off = (parts.timeZoneName || 'GMT').replace('GMT', '') || '+00:00';
  const Z = off.replace(':', '');
  const u = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 }[parts.weekday];
  return pattern
    .replace('yyyy', parts.year).replace('MM', parts.month).replace('dd', parts.day)
    .replace('HH', parts.hour).replace('mm', parts.minute).replace('u', String(u)).replace('Z', Z);
}

const TEST_SEED = ["רותם", "נדב", "שקד", "עמית", "יואב", "אלון", "הראל", "גלעד", "טליה", "עידן", "עומר", "אסף", "דורון", "ליאור", "יונתן כהן", "מתן לוי"];

function loadServer(opts = {}) {
  const files = new Map();
  let seq = 0;
  const props = new Map();
  let clock = null;
  let sleeps = 0;
  const fetched = [], triggers = [];
  let pushStatus = () => 201;                    // what the push service answers, per endpoint
  let flaky = 0, down = false;                   // Drive failing for the next n lookups, or for now
  const hiccup = () => {
    if (down) throw new Error('Service error: Drive');
    if (flaky > 0) { flaky--; throw new Error('Service error: Drive'); }
  };

  function blob(buf, mime, name) {
    const b = {
      _buf: buf,
      getBytes: () => toBytes(buf),
      getDataAsString: () => buf.toString('utf8'),
      getContentType: () => mime,
      getName: () => name,
      setName(n) { name = n; return b; }
    };
    return b;
  }
  function mkFile(name, buf, mime) {
    const id = 'f' + (++seq) + crypto.randomBytes(6).toString('hex');
    const f = { id, name, buf, mime, trashed: false, prev: null, stale: 0 };
    f.api = {
      getId: () => id,
      getName: () => f.name,
      // f.stale > 0: the next reads still see the content from before the last write (a slow Drive)
      getBlob: () => (f.stale > 0 && f.prev ? (f.stale--, blob(f.prev, f.mime, f.name)) : blob(f.buf, f.mime, f.name)),
      setContent: s => { f.prev = f.buf; f.buf = Buffer.from(String(s), 'utf8'); return f.api; },
      setTrashed: v => { f.trashed = !!v; return f.api; },
      isTrashed: () => f.trashed,
      getUrl: () => 'https://drive.google.com/file/d/' + id,
      getSize: () => f.buf.length
    };
    files.set(id, f);
    return f.api;
  }
  function mkFolder(name) {
    const id = 'd' + (++seq);
    const f = { id, name, folder: true };
    f.api = {
      getId: () => id,
      getName: () => name,
      isTrashed: () => false,
      getUrl: () => 'https://drive.google.com/drive/folders/' + id,
      createFile: (a, content, mime) => (typeof a === 'string' ? mkFile(a, Buffer.from(String(content), 'utf8'), mime) : mkFile(a.getName(), a._buf, a.getContentType())),
      createFolder: n => mkFolder(n)
    };
    files.set(id, f);
    return f.api;
  }

  const ctx = {
    console,
    DriveApp: {
      createFolder: n => mkFolder(n),
      getFolderById: id => { hiccup(); const f = files.get(id); if (!f || !f.folder) throw new Error('No folder ' + id); return f.api; },
      getFileById: id => { hiccup(); const f = files.get(id); if (!f || f.folder) throw new Error('No file ' + id); return f.api; }
    },
    Utilities: {
      getUuid: () => crypto.randomUUID(),
      sleep: () => { sleeps++; },
      base64Decode: s => toBytes(Buffer.from(String(s), 'base64')),
      base64Encode: b => (typeof b === 'string' ? Buffer.from(b, 'utf8') : fromBytes(b)).toString('base64'),
      base64EncodeWebSafe: b => (typeof b === 'string' ? Buffer.from(b, 'utf8') : fromBytes(b)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_'),
      newBlob: (bytes, mime, name) => blob(fromBytes(bytes), mime, name),
      computeDigest: (alg, s) => toBytes(crypto.createHash('sha256').update(String(s), 'utf8').digest()),
      DigestAlgorithm: { SHA_256: 'SHA_256' },
      Charset: { UTF_8: 'UTF_8' },
      formatDate
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: k => (props.has(k) ? props.get(k) : null),
        setProperty: (k, v) => { props.set(k, String(v)); }
      })
    },
    Logger: { log: () => {} },
    UrlFetchApp: {
      fetch: () => ({ getResponseCode: () => 204, getContentText: () => '' }),
      fetchAll: reqs => reqs.map(r => { fetched.push(r); const c = pushStatus(r.url); return { getResponseCode: () => c, getContentText: () => '' }; })
    },
    ScriptApp: {
      getProjectTriggers: () => triggers.map(h => ({ getHandlerFunction: () => h })),
      newTrigger: h => ({ timeBased: () => ({ everyMinutes: () => ({ create: () => { triggers.push(h); } }) }) })
    },
    LockService: { getScriptLock: () => ({ waitLock() {}, tryLock: () => !opts.lockBusy, releaseLock() {} }) },
    ContentService: {
      createTextOutput: s => ({ setMimeType() { return this; }, getContent: () => s }),
      MimeType: { JSON: 'application/json' }
    }
  };
  vm.createContext(ctx);
  // The real code starts with no names; tests start with 16 made-up trainees, as the course once did.
  const code = fs.readFileSync(opts.code || path.join(__dirname, '..', 'server', 'Code.gs'), 'utf8')
    .replace('const SEED = [];', 'const SEED = ' + JSON.stringify(opts.seed || TEST_SEED) + ';');
  vm.runInContext(code, ctx, { filename: 'Code.gs' });
  ctx.now_ = () => (clock == null ? Date.now() : clock);

  const call = q => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(q) } }).getContent());
  return {
    ctx,
    call,
    files,
    setNow: t => { clock = t; },
    now: () => ctx.now_(),
    data: () => JSON.parse(files.get(props.get('DATA_ID')).buf.toString('utf8')),
    staleReads: n => { files.get(props.get('DATA_ID')).stale = n; },
    sleeps: () => sleeps,
    fetched,
    triggers,
    pushStatus: f => { pushStatus = f; },
    flaky: n => { flaky = n; },
    down: v => { down = !!v; },
    props,
    formatDate
  };
}

module.exports = { loadServer, formatDate };
