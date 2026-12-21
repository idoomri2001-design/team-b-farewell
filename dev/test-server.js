// Tests for server/Code.gs, run in Node with the stand-in services: node dev/test-server.js
const assert = require('assert/strict');
const { loadServer } = require('./gas-mock');

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('ok  ' + name); }
  catch (e) { console.log('FAIL ' + name); console.log(e); process.exitCode = 1; }
}
const ok = r => { assert.equal(r.ok, true, JSON.stringify(r)); return r; };
const err = (r, code) => { assert.equal(r.ok, false, JSON.stringify(r)); assert.equal(r.error, code, JSON.stringify(r)); return r; };

// Wall-clock time in Israel → ms (via the server's own helper, checked separately below).
const S = loadServer();
const il = (y, m, d, hh, mm) => S.ctx.localMs_(y, m, d, hh, mm);

test('Israel time: winter is UTC+2, summer is UTC+3', () => {
  assert.equal(il(2026, 12, 21, 20, 0), Date.UTC(2026, 11, 21, 18, 0));
  assert.equal(il(2026, 7, 1, 20, 0), Date.UTC(2026, 6, 1, 17, 0));
});

test('moments cross the end of daylight saving time', () => {
  const rule = { auto: true, time: '20:00', days: [0, 1, 2, 3, 4, 5, 6] };
  const m = S.ctx.moments_(rule, il(2026, 10, 23, 12, 0), il(2026, 10, 27, 23, 0), 10);
  assert.deepEqual(Array.from(m), [
    Date.UTC(2026, 9, 23, 17, 0), Date.UTC(2026, 9, 24, 17, 0),
    Date.UTC(2026, 9, 25, 18, 0), Date.UTC(2026, 9, 26, 18, 0), Date.UTC(2026, 9, 27, 18, 0)
  ]);
});

test('moments skip days that are off and stop at max', () => {
  // 2026-12-20 is a Sunday (0). Only Sunday to Thursday.
  const rule = { auto: true, time: '08:30', days: [0, 1, 2, 3, 4] };
  const m = S.ctx.moments_(rule, il(2026, 12, 20, 9, 0), il(2027, 1, 2, 9, 0), 100);
  const days = m.map(t => new Date(t + 2 * 3600000).getUTCDay());
  assert.ok(days.every(x => x <= 4));
  assert.equal(m.length, 9); // Mon 21 .. Thu 24, Sun 27 .. Thu 31 = 4 + 5
  assert.equal(S.ctx.moments_(rule, il(2026, 12, 20, 9, 0), il(2027, 1, 2, 9, 0), 3).length, 3);
  assert.equal(S.ctx.moments_({ ...rule, days: [] }, 0, Date.now(), 5).length, 0);
});

// ---------- a whole run ----------
const T0 = il(2026, 12, 21, 10, 0); // Monday morning
S.setNow(T0);
const PW = 'secret1';
let A; // admin view
const tok = name => A.people.find(p => p.name === name).token;
const pid = name => A.people.find(p => p.name === name).id;
const me = name => S.call({ a: 'me', t: tok(name) });

test('no admin yet, then claim', () => {
  err(S.call({ a: 'adm', pw: PW }), 'no_admin');
  err(S.call({ a: 'adm.claim', pw: '12' }), 'short');
  A = ok(S.call({ a: 'adm.claim', pw: PW }));
  err(S.call({ a: 'adm.claim', pw: 'other' }), 'exists');
  err(S.call({ a: 'adm', pw: 'wrong' }), 'unauthorized');
  A = ok(S.call({ a: 'adm', pw: PW }));
  assert.equal(A.people.length, 16);
  assert.equal(A.phase, 'setup');
  assert.equal(new Set(A.people.map(p => p.token)).size, 16);
});

test('a wrong link is refused', () => {
  err(S.call({ a: 'me', t: 'nope' }), 'unauthorized');
  err(S.call({ a: 'me' }), 'unauthorized');
});

test('setup: a trainee sees only that it has not started', () => {
  const r = ok(me('רותם'));
  assert.equal(r.phase, 'setup');
  assert.equal(r.people, undefined);
  err(S.call({ a: 'save', t: tok('רותם'), to: pid('נדב'), text: 'x' }), 'closed');
});

let photoId, audioId;
test('writing: cards, uploads, letters', () => {
  A = ok(S.call({ a: 'adm.phase', pw: PW, phase: 'writing' }));
  const r = ok(me('רותם'));
  assert.equal(r.phase, 'writing');
  assert.equal(r.people.length, 15);
  assert.ok(!r.people.some(p => p.name === 'רותם'));
  assert.equal(r.sealed, 0);

  photoId = ok(S.call({ a: 'up', t: tok('רותם'), kind: 'photo', mime: 'image/jpeg', data: Buffer.from('JPEGDATA').toString('base64') })).id;
  audioId = ok(S.call({ a: 'up', t: tok('רותם'), kind: 'audio', mime: 'audio/mp4', data: Buffer.from('AUDIO').toString('base64') })).id;
  err(S.call({ a: 'up', t: tok('רותם'), kind: 'photo', mime: 'text/html', data: 'eA==' }), 'bad_type');

  const c = ok(S.call({ a: 'save', t: tok('רותם'), to: pid('נדב'), text: '  =1+1 שלום אחי\r\nזוכר?  ', photos: [photoId, 'fake'], audio: audioId, audioDur: 12.4 })).card;
  assert.equal(c.text, '=1+1 שלום אחי\nזוכר?');
  assert.deepEqual(c.photos, [photoId]);
  assert.equal(c.audio, audioId);

  err(S.call({ a: 'save', t: tok('רותם'), to: pid('רותם'), text: 'me' }), 'bad_target');
  err(S.call({ a: 'save', t: tok('רותם'), to: pid('נדב'), text: '   ' }), 'empty');
  // someone else's upload cannot be attached
  ok(S.call({ a: 'save', t: tok('שקד'), to: pid('נדב'), text: 'משקד', photos: [photoId] }));
  assert.deepEqual(S.data().cards.find(x => x.from === pid('שקד')).photos, []);

  assert.equal(ok(me('נדב')).sealed, 2);
  ok(S.call({ a: 'letter', t: tok('נדב'), text: 'מכתב לעצמי' }));
  assert.equal(ok(me('נדב')).letter.text, 'מכתב לעצמי');
});

test('writing: media only for its uploader', () => {
  const r = ok(S.call({ a: 'media', t: tok('רותם'), id: photoId }));
  assert.equal(Buffer.from(r.data, 'base64').toString(), 'JPEGDATA');
  err(S.call({ a: 'media', t: tok('נדב'), id: photoId }), 'forbidden');
  ok(S.call({ a: 'adm.media', pw: PW, id: photoId }));
});

test('editing a card trashes the files it no longer uses', () => {
  const p2 = ok(S.call({ a: 'up', t: tok('רותם'), kind: 'photo', mime: 'image/png', data: Buffer.from('PNG').toString('base64') })).id;
  ok(S.call({ a: 'save', t: tok('רותם'), to: pid('נדב'), text: 'שלום אחי, גרסה 2', photos: [p2], audio: audioId }));
  assert.equal(S.ctx.DriveApp.getFileById(photoId).isTrashed(), true);
  photoId = p2;
  assert.equal(ok(me('נדב')).sealed, 2);
});

test('staff write to trainees but get no cards and no letter', () => {
  A = ok(S.call({ a: 'adm.person', pw: PW, name: 'המפקד', role: 'staff' }));
  const r = ok(me('המפקד'));
  assert.equal(r.me.role, 'staff');
  assert.equal(r.sealed, undefined);
  assert.equal(r.people.length, 16);
  ok(S.call({ a: 'save', t: tok('המפקד'), to: pid('נדב'), text: 'מהמפקד' }));
  err(S.call({ a: 'save', t: tok('רותם'), to: pid('המפקד'), text: 'לסגל' }), 'bad_target');
  err(S.call({ a: 'letter', t: tok('המפקד'), text: 'x' }), 'not_trainee');
});

test('a removed trainee gets nothing and cannot log in', () => {
  A = ok(S.call({ a: 'adm.remove', pw: PW, id: pid('ליאור') }));
  err(me('ליאור'), 'unauthorized');
  assert.ok(!ok(me('רותם')).people.some(p => p.name === 'ליאור'));
  A = ok(S.call({ a: 'adm.remove', pw: PW, id: pid('ליאור'), restore: true }));
  ok(me('ליאור'));
});

test('admin sees all cards but not the text of letters', () => {
  A = ok(S.call({ a: 'adm', pw: PW }));
  assert.equal(A.cards.length, 3);
  assert.ok(A.cards.every(c => typeof c.text === 'string'));
  assert.deepEqual(Object.keys(A.letters), [pid('נדב')]);
  assert.equal(A.letters[pid('נדב')].text, undefined);
});

let viewStart;
test('viewing: writing closes, order is shuffled, nothing open yet', () => {
  viewStart = T0 + 3600000; // 11:00
  S.setNow(viewStart);
  A = ok(S.call({ a: 'adm.phase', pw: PW, phase: 'viewing' }));
  assert.equal(A.reveal.N, 4); // נדב: 3 cards + letter
  assert.equal(A.order[pid('נדב')].length, 4);
  assert.equal(A.order[pid('נדב')][3], 'L');
  assert.equal(A.reveal.count, 0);
  assert.equal(A.reveal.next, il(2026, 12, 21, 20, 0));
  err(S.call({ a: 'save', t: tok('רותם'), to: pid('נדב'), text: 'late' }), 'closed');
  const v = ok(me('נדב')).viewing;
  assert.equal(v.cards.length, 0);
  assert.equal(v.remaining, 4);
  assert.equal(v.total, 4);
  assert.equal(v.next, il(2026, 12, 21, 20, 0));
  assert.equal(ok(me('רותם')).viewing.total, 0);
  err(S.call({ a: 'media', t: tok('נדב'), id: photoId }), 'forbidden');
});

test('viewing: one card opens at the set hour, a second the next day', () => {
  S.setNow(il(2026, 12, 21, 19, 59));
  assert.equal(ok(me('נדב')).viewing.cards.length, 0);
  S.setNow(il(2026, 12, 21, 20, 0));
  let v = ok(me('נדב')).viewing;
  assert.equal(v.cards.length, 1);
  assert.equal(v.cards[0].at, il(2026, 12, 21, 20, 0));
  assert.equal(v.next, il(2026, 12, 22, 20, 0));
  S.setNow(il(2026, 12, 22, 21, 0));
  v = ok(me('נדב')).viewing;
  assert.equal(v.cards.length, 2);
  assert.equal(v.remaining, 2);
  assert.ok(v.cards.every(c => c.fromName));
});

test('viewing: open now, pause, letter comes last, then done', () => {
  A = ok(S.call({ a: 'adm.open', pw: PW }));
  assert.equal(A.reveal.count, 3);
  A = ok(S.call({ a: 'adm.rule', pw: PW, auto: false, time: '20:00', days: [0, 1, 2, 3, 4, 5, 6] }));
  S.setNow(il(2026, 12, 25, 21, 0));
  assert.equal(ok(S.call({ a: 'adm', pw: PW })).reveal.count, 3);
  let v = ok(me('נדב')).viewing;
  assert.equal(v.next, null);
  A = ok(S.call({ a: 'adm.rule', pw: PW, auto: true, time: '07:15', days: [5] })); // Fridays only
  assert.equal(A.reveal.count, 3);
  assert.equal(A.reveal.next, il(2027, 1, 1, 7, 15));
  S.setNow(il(2027, 1, 1, 7, 15));
  v = ok(me('נדב')).viewing;
  assert.equal(v.cards.length, 4);
  assert.equal(v.cards[3].id, 'L');
  assert.equal(v.cards[3].text, 'מכתב לעצמי');
  assert.equal(v.remaining, 0);
  assert.equal(v.next, null);
  err(S.call({ a: 'adm.open', pw: PW }), 'done');
});

test('viewing: open media, mark opened, send a heart and a thank-you', () => {
  const card = ok(me('נדב')).viewing.cards.find(c => c.fromName === 'רותם');
  assert.ok(card);
  const r = ok(S.call({ a: 'media', t: tok('נדב'), id: card.photos[0] }));
  assert.equal(Buffer.from(r.data, 'base64').toString(), 'PNG');
  ok(S.call({ a: 'open', t: tok('נדב'), id: card.id }));
  ok(S.call({ a: 'open', t: tok('נדב'), id: 'L' }));
  err(S.call({ a: 'open', t: tok('רותם'), id: card.id }), 'not_open');
  ok(S.call({ a: 'heart', t: tok('נדב'), id: card.id, heart: true, reply: 'תודה אחי ❤️' }));
  err(S.call({ a: 'heart', t: tok('שקד'), id: card.id, heart: true }), 'not_found');
  const w = ok(me('רותם')).written.find(c => c.id === card.id);
  assert.equal(w.heart, true);
  assert.equal(w.reply, 'תודה אחי ❤️');
  const v = ok(me('נדב')).viewing;
  assert.ok(v.cards.find(c => c.id === card.id).opened);
  assert.ok(v.cards.find(c => c.id === 'L').opened);
});

test('viewing: cannot go back once cards opened; hidden cards disappear', () => {
  err(S.call({ a: 'adm.phase', pw: PW, phase: 'writing' }), 'started');
  const c = A.cards.find(x => x.from === pid('שקד'));
  A = ok(S.call({ a: 'adm.hide', pw: PW, id: c.id, hidden: true }));
  assert.ok(!ok(me('נדב')).viewing.cards.some(x => x.id === c.id));
});

test('a fresh run: back to writing is fine while nothing is open', () => {
  const S2 = loadServer();
  S2.setNow(T0);
  ok(S2.call({ a: 'adm.claim', pw: PW }));
  ok(S2.call({ a: 'adm.phase', pw: PW, phase: 'writing' }));
  const B = ok(S2.call({ a: 'adm.phase', pw: PW, phase: 'viewing' }));
  assert.equal(B.reveal.N, 0);
  const B2 = ok(S2.call({ a: 'adm.phase', pw: PW, phase: 'writing' }));
  assert.equal(B2.phase, 'writing');
  assert.equal(B2.order, null);
  ok(S2.call({ a: 'adm.pw', pw: PW, next: 'newpass' }));
  err(S2.call({ a: 'adm', pw: PW }), 'unauthorized');
  ok(S2.call({ a: 'adm', pw: 'newpass' }));
});

test('a slow Drive read never makes a change overwrite the one before it', () => {
  const S3 = loadServer();
  S3.setNow(T0);
  ok(S3.call({ a: 'adm.claim', pw: PW }));
  ok(S3.call({ a: 'adm.title', pw: PW, title: 'ראשון' }));
  S3.staleReads(3);                              // the next 3 reads still see the file before 'ראשון'
  ok(S3.call({ a: 'adm.phase', pw: PW, phase: 'writing' }));
  const d = S3.data();
  assert.equal(d.title, 'ראשון');                // not lost
  assert.equal(d.phase, 'writing');
  assert.ok(S3.sleeps() >= 1);
  assert.equal(String(d.rev), S3.props.get('REV'));
  // a backup restored by hand (older rev) is accepted after a short wait instead of blocking forever
  S3.props.set('REV', String(d.rev + 50));
  const before = S3.sleeps();
  ok(S3.call({ a: 'adm.title', pw: PW, title: 'אחרי שחזור' }));
  assert.equal(S3.data().title, 'אחרי שחזור');
  assert.ok(S3.sleeps() - before >= 12);
});

test('the owner can clear a forgotten admin password from the editor', () => {
  const S5 = loadServer();
  ok(S5.call({ a: 'adm.claim', pw: PW }));
  S5.ctx.resetAdminPassword();
  err(S5.call({ a: 'adm', pw: PW }), 'no_admin');
  ok(S5.call({ a: 'adm.claim', pw: 'another' }));
  ok(S5.call({ a: 'adm', pw: 'another' }));
});

test('an upload that lands just as the writing closes is refused and its file thrown away', () => {
  const S6 = loadServer();
  S6.setNow(T0);
  ok(S6.call({ a: 'adm.claim', pw: PW }));
  ok(S6.call({ a: 'adm.phase', pw: PW, phase: 'writing' }));
  const t6 = S6.data().people[0].token;
  const store = S6.ctx.storeUpload_;
  let fileId = null;
  S6.ctx.storeUpload_ = (me, q) => {             // the admin closes the writing while the photo uploads
    const u = store(me, q);
    fileId = u.id;
    ok(S6.call({ a: 'adm.phase', pw: PW, phase: 'viewing' }));
    return u;
  };
  err(S6.call({ a: 'up', t: t6, kind: 'photo', mime: 'image/jpeg', data: Buffer.from('X').toString('base64') }), 'closed');
  assert.ok(fileId && S6.files.get(fileId).trashed);
  assert.ok(!S6.data().media[fileId]);
  S6.ctx.storeUpload_ = store;
  err(S6.call({ a: 'up', t: t6, kind: 'photo', mime: 'image/jpeg', data: Buffer.from('X').toString('base64') }), 'closed');
});

test('the first request makes exactly one data file', () => {
  const S7 = loadServer();
  S7.ctx.doGet();
  const id = S7.props.get('DATA_ID');
  assert.ok(id && S7.props.get('MEDIA_ID') && S7.props.get('BACKUP_ID'));
  ok(S7.call({ a: 'adm.claim', pw: PW }));
  assert.equal(S7.props.get('DATA_ID'), id);
  assert.equal(Array.from(S7.files.values()).filter(f => f.name === 'data.json').length, 1);
});

test('a passing Drive error is retried, and the data file is never replaced', () => {
  const S8 = loadServer();
  S8.setNow(T0);
  ok(S8.call({ a: 'adm.claim', pw: PW }));
  const id = S8.props.get('DATA_ID'), media = S8.props.get('MEDIA_ID');
  S8.flaky(3);                                   // the next three Drive lookups fail
  ok(S8.call({ a: 'adm.title', pw: PW, title: 'אחרי תקלה' }));
  assert.equal(S8.data().title, 'אחרי תקלה');
  S8.down(true);                                 // Drive stays down for longer than the retries
  err(S8.call({ a: 'adm', pw: PW }), 'server');
  err(S8.call({ a: 'me', t: S8.data().people[0].token }), 'server');
  S8.down(false);
  assert.equal(S8.props.get('DATA_ID'), id);
  assert.equal(Array.from(S8.files.values()).filter(f => f.name === 'data.json').length, 1);
  ok(S8.call({ a: 'adm', pw: PW }));
  ok(S8.call({ a: 'adm.phase', pw: PW, phase: 'writing' }));
  S8.flaky(2);                                   // an upload during a hiccup still lands in the same folder
  ok(S8.call({ a: 'up', t: S8.data().people[0].token, kind: 'photo', mime: 'image/jpeg', data: Buffer.from('X').toString('base64') }));
  assert.equal(S8.props.get('MEDIA_ID'), media);
});

test("a hidden card keeps its turn, and the countdown skips to the next card the trainee will see", () => {
  const S9 = loadServer();
  S9.setNow(T0);
  let B = ok(S9.call({ a: 'adm.claim', pw: PW }));
  ok(S9.call({ a: 'adm.phase', pw: PW, phase: 'writing' }));
  const tk = n => B.people.find(p => p.name === n).token, id = n => B.people.find(p => p.name === n).id;
  ['רותם', 'שקד', 'עמית'].forEach(n => ok(S9.call({ a: 'save', t: tk(n), to: id('נדב'), text: 'מ' + n })));
  ok(S9.call({ a: 'save', t: tk('נדב'), to: id('רותם'), text: 'לרותם' }));
  B = ok(S9.call({ a: 'adm.phase', pw: PW, phase: 'viewing' }));
  const ord = B.order[id('נדב')];
  B = ok(S9.call({ a: 'adm.hide', pw: PW, id: ord[1], hidden: true }));   // the second turn
  S9.setNow(il(2026, 12, 21, 21, 0));                                    // after the first evening
  const v = ok(S9.call({ a: 'me', t: tk('נדב') })).viewing;
  assert.equal(v.cards.length, 1);
  assert.equal(v.remaining, 1);
  assert.equal(v.total, 2);
  assert.equal(v.next, il(2026, 12, 23, 20, 0));                        // not the 22nd: that turn is the hidden card
  const g = ok(S9.call({ a: 'me', t: tk('רותם') })).viewing;            // one card: opened, nothing more to wait for
  assert.equal(g.cards.length, 1);
  assert.equal(g.next, null);
});

test('notifications: a valid signed push to each phone, for writing, reveals, tests and admin messages', () => {
  const crypto = require('crypto');
  const S10 = loadServer();
  S10.setNow(T0);
  let B = ok(S10.call({ a: 'adm.claim', pw: PW }));
  const tk = n => B.people.find(p => p.name === n).token, id = n => B.people.find(p => p.name === n).id;
  const APPLE = 'https://web.push.apple.com/QAbc123', FCM = 'https://fcm.googleapis.com/fcm/send/xyz';
  const key = ok(S10.call({ a: 'push.key', t: tk('נדב') })).key;
  assert.equal(ok(S10.call({ a: 'push.key', t: tk('רותם') })).key, key);          // one key for everyone
  err(S10.call({ a: 'push.sub', t: tk('נדב'), sub: { endpoint: 'https://evil.example.com/x' } }), 'bad_endpoint');
  ok(S10.call({ a: 'push.sub', t: tk('נדב'), sub: { endpoint: APPLE }, site: 'https://idoomri2001-design.github.io/team-b-farewell/' }));
  ok(S10.call({ a: 'push.sub', t: tk('רותם'), sub: { endpoint: FCM } }));
  assert.deepEqual(S10.triggers, ['pushTick']);
  assert.equal(ok(S10.call({ a: 'me', t: tk('נדב') })).push.n, 1);

  // the test push: one request, signed so that the public key verifies it
  ok(S10.call({ a: 'push.test', t: tk('נדב') }));
  assert.equal(S10.fetched.length, 1);
  const r = S10.fetched[0];
  assert.equal(r.url, APPLE);
  assert.equal(r.payload, '');
  const m = /^vapid t=([^,]+), k=(.+)$/.exec(r.headers.Authorization);
  assert.ok(m && m[2] === key);
  const [h, c, sig] = m[1].split('.');
  const claims = JSON.parse(Buffer.from(c, 'base64url').toString());
  assert.equal(claims.aud, 'https://web.push.apple.com');
  assert.equal(claims.sub, 'https://idoomri2001-design.github.io/team-b-farewell/');
  assert.ok(claims.exp > T0 / 1000);
  const pub = Buffer.from(key, 'base64url');
  assert.equal(pub.length, 65);
  const jwk = { kty: 'EC', crv: 'P-256', x: pub.subarray(1, 33).toString('base64url'), y: pub.subarray(33).toString('base64url') };
  assert.ok(crypto.verify('sha256', Buffer.from(h + '.' + c), { key: crypto.createPublicKey({ key: jwk, format: 'jwk' }), dsaEncoding: 'ieee-p1363' }, Buffer.from(sig, 'base64url')));
  assert.equal(ok(S10.call({ a: 'note', t: tk('נדב') })).note.title, 'ההתראות עובדות ✓');

  // writing opens: everyone with notifications hears
  S10.fetched.length = 0;
  ok(S10.call({ a: 'adm.phase', pw: PW, phase: 'writing' }));
  assert.deepEqual(S10.fetched.map(x => x.url).sort(), [APPLE, FCM].sort());
  assert.equal(ok(S10.call({ a: 'note', t: tk('רותם') })).note.title, 'הכתיבה נפתחה ✍️');
  ['רותם', 'שקד'].forEach(n => ok(S10.call({ a: 'save', t: tk(n), to: id('נדב'), text: 'מ' + n })));

  // writing closes, then the 20:00 reveal is noticed by the timer, once
  S10.fetched.length = 0;
  ok(S10.call({ a: 'adm.phase', pw: PW, phase: 'viewing' }));
  assert.deepEqual(S10.fetched.map(x => x.url), [APPLE]);                       // רותם got no cards
  assert.match(ok(S10.call({ a: 'note', t: tk('נדב') })).note.body, /היום ב־20:00/);
  S10.fetched.length = 0;
  S10.setNow(il(2026, 12, 21, 19, 58)); S10.ctx.pushTick();
  assert.equal(S10.fetched.length, 0);
  S10.setNow(il(2026, 12, 21, 20, 3)); S10.ctx.pushTick();
  assert.deepEqual(S10.fetched.map(x => x.url), [APPLE]);
  const n1 = ok(S10.call({ a: 'note', t: tk('נדב') })).note;
  assert.equal(n1.title, 'קלף חדש מחכה לך 🎴');
  assert.match(n1.body, /עוד קלף אחד בדרך/);
  S10.ctx.pushTick();
  assert.equal(S10.fetched.length, 1);                                           // not twice

  // "open now" notifies at once; a phone that is gone (410) is forgotten
  S10.fetched.length = 0;
  S10.pushStatus(u => (u === APPLE ? 410 : 201));
  ok(S10.call({ a: 'adm.open', pw: PW }));
  assert.deepEqual(S10.fetched.map(x => x.url), [APPLE]);
  assert.equal(ok(S10.call({ a: 'me', t: tk('נדב') })).push.n, 0);
  S10.pushStatus(() => 201);

  // a message from the admin to everyone; the admin sees who has notifications
  S10.fetched.length = 0;
  const v = ok(S10.call({ a: 'adm.push', pw: PW, body: 'מחר בבוקר מסדר' }));
  assert.equal(v.sent, 1);
  assert.deepEqual(v.push.on, [id('רותם')]);
  assert.deepEqual(S10.fetched.map(x => x.url), [FCM]);
  assert.equal(ok(S10.call({ a: 'note', t: tk('רותם') })).note.body, 'מחר בבוקר מסדר');
  err(S10.call({ a: 'adm.push', pw: PW, body: ' ' }), 'empty');
  ok(S10.call({ a: 'push.unsub', t: tk('רותם'), endpoint: FCM }));
  err(S10.call({ a: 'push.test', t: tk('רותם') }), 'no_subs');
});

test('a busy lock answers "busy" rather than crashing', () => {
  const S4 = loadServer({ lockBusy: true });
  err(S4.call({ a: 'adm.claim', pw: PW }), 'busy');
});

console.log(`\n${passed} passed${process.exitCode ? ', some FAILED' : ''}`);
