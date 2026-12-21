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
  assert.equal(d.teams.b.title, 'ראשון');        // not lost
  assert.equal(d.teams.b.phase, 'writing');
  assert.ok(S3.sleeps() >= 1);
  assert.equal(String(d.rev), S3.props.get('REV'));
  // a backup restored by hand (older rev) is accepted after a short wait instead of blocking forever
  S3.props.set('REV', String(d.rev + 50));
  const before = S3.sleeps();
  ok(S3.call({ a: 'adm.title', pw: PW, title: 'אחרי שחזור' }));
  assert.equal(S3.data().teams.b.title, 'אחרי שחזור');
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
  assert.equal(S8.data().teams.b.title, 'אחרי תקלה');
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

// ---------- teams ----------

const V1 = process.env.V1_CODE || require('path').join(__dirname, 'fixtures', 'Code.v1.gs');

test('data from the one-team version becomes team ב׳: same links, cards, schedule and password', () => {
  const fs = require('fs');
  if (!fs.existsSync(V1)) { console.log('    (skipped: no old version at ' + V1 + ')'); return; }
  const O = loadServer({ code: V1 });
  O.setNow(T0);
  O.ctx.setupNotifications();
  let a = ok(O.call({ a: 'adm.claim', pw: PW }));
  a = ok(O.call({ a: 'adm.person', pw: PW, name: 'המ״פ', role: 'staff' }));
  const otk = n => a.people.find(p => p.name === n).token, oid = n => a.people.find(p => p.name === n).id;
  ok(O.call({ a: 'adm.title', pw: PW, title: 'צוות ב׳ נפרדים!' }));
  ok(O.call({ a: 'adm.phase', pw: PW, phase: 'writing' }));
  ok(O.call({ a: 'save', t: otk('רותם'), to: oid('נדב'), text: 'לפני' }));
  ok(O.call({ a: 'save', t: otk('המ״פ'), to: oid('נדב'), text: 'מהמ״פ' }));
  ok(O.call({ a: 'letter', t: otk('נדב'), text: 'לעצמי' }));
  ok(O.call({ a: 'push.sub', t: otk('נדב'), sub: { endpoint: 'https://web.push.apple.com/QOLD' } }));
  ok(O.call({ a: 'adm.phase', pw: PW, phase: 'viewing' }));
  O.setNow(il(2026, 12, 21, 20, 1));
  O.ctx.pushTick();                                // first card opens and is notified
  const before = ok(O.call({ a: 'me', t: otk('נדב') }));
  assert.equal(before.viewing.cards.length, 1);

  // the same data file, read by the new code
  const N = loadServer();
  N.setNow(il(2026, 12, 21, 20, 2));
  N.ctx.doGet();
  N.files.get(N.props.get('DATA_ID')).buf = Buffer.from(JSON.stringify(O.data()), 'utf8');
  for (const k of ['VAPID_D', 'VAPID_PUB']) if (O.props.get(k)) N.props.set(k, O.props.get(k));
  const A2 = ok(N.call({ a: 'adm', pw: PW }));
  assert.equal(A2.scope.sup, true);
  assert.deepEqual(A2.teams.map(t => [t.id, t.name, t.phase]), [['b', 'צוות ב׳', 'viewing']]);
  assert.equal(A2.title, 'צוות ב׳ נפרדים!');
  assert.equal(A2.people.length, 17);
  assert.equal(A2.cards.length, 2);
  assert.equal(A2.reveal.count, 1);
  const after = ok(N.call({ a: 'me', t: otk('נדב') }));
  assert.equal(after.title, 'צוות ב׳ נפרדים!');
  assert.deepEqual(after.viewing.cards.map(c => c.id), before.viewing.cards.map(c => c.id));
  assert.equal(after.viewing.total, before.viewing.total);
  assert.equal(after.push.n, 1);
  assert.equal(ok(N.call({ a: 'me', t: otk('המ״פ') })).me.role, 'staff');
  // nothing is notified twice after the update; the next card is
  N.ctx.pushTick();
  assert.equal(N.fetched.length, 0);
  N.setNow(il(2026, 12, 22, 20, 1));
  N.ctx.pushTick();
  assert.equal(N.fetched.length, 1);
  const d = N.data();
  assert.equal(d.v, 2);
  assert.equal(d.phase, undefined);
  assert.equal(d.teams.b.notified, 2);
});

test('teams: each sees only itself; staff write to the teams they were given; commanders manage only theirs', () => {
  const M = loadServer();
  M.setNow(T0);
  let S = ok(M.call({ a: 'adm.claim', pw: PW }));
  assert.deepEqual(S.teams.map(t => t.id), ['b']);
  // two more teams
  S = ok(M.call({ a: 'adm.team.add', pw: PW, name: 'צוות א׳' }));
  assert.equal(S.scope.team, 'a');
  assert.equal(S.title, 'צוות א׳ נפרדים');
  assert.equal(S.people.length, 0);
  err(M.call({ a: 'adm.team.add', pw: PW, name: 'צוות א׳' }), 'exists');
  S = ok(M.call({ a: 'adm.people', pw: PW, team: 'a', names: 'אלף1\nאלף2\n\nאלף3, אלף2' }));
  assert.equal(S.added, 3);
  S = ok(M.call({ a: 'adm.team.add', pw: PW, name: 'צוות ג׳' }));
  assert.equal(S.scope.team, 'c');
  S = ok(M.call({ a: 'adm.people', pw: PW, team: 'c', names: 'גימל1\nגימל2' }));
  // a staff member for all three teams, and one only for ג׳
  S = ok(M.call({ a: 'adm.person', pw: PW, team: 'c', name: 'המ״פ', role: 'staff', teams: ['a', 'b', 'c', 'zz'] }));
  const mp = S.people.find(p => p.name === 'המ״פ');
  assert.deepEqual(mp.teams, ['a', 'b', 'c']);
  S = ok(M.call({ a: 'adm.person', pw: PW, team: 'c', name: 'מ״מ ג׳', role: 'staff' }));
  // commanders' passwords
  err(M.call({ a: 'adm.team.pw', pw: PW, team: 'a', next: PW }), 'pw_taken');
  ok(M.call({ a: 'adm.team.pw', pw: PW, team: 'a', next: 'alef-pw' }));
  err(M.call({ a: 'adm.team.pw', pw: PW, team: 'c', next: 'alef-pw' }), 'pw_taken');
  S = ok(M.call({ a: 'adm.team.pw', pw: PW, team: 'c', next: 'gimel-pw' }));
  assert.deepEqual(S.teams.map(t => [t.id, t.pw, t.n]), [['b', false, 16], ['a', true, 3], ['c', true, 2]]);

  const all = M.data().people, P = n => all.find(p => p.name === n);
  const call = (n, q) => M.call(Object.assign({ t: P(n).token }, q));

  // a commander sees only their team, and the team param can't reach another
  let CA = ok(M.call({ a: 'adm', pw: 'alef-pw' }));
  assert.deepEqual(CA.scope, { sup: false, team: 'a' });
  assert.deepEqual(CA.teams.map(t => t.id), ['a']);
  assert.equal(CA.folderUrl, '');
  assert.deepEqual(CA.people.map(p => p.name).sort(), ['אלף1', 'אלף2', 'אלף3', 'המ״פ'].sort());
  CA = ok(M.call({ a: 'adm', pw: 'alef-pw', team: 'b' }));
  assert.equal(CA.scope.team, 'a');
  err(M.call({ a: 'adm.team.add', pw: 'alef-pw', name: 'x' }), 'forbidden');
  err(M.call({ a: 'adm.team.pw', pw: 'alef-pw', team: 'c', next: 'zzzz' }), 'forbidden');
  err(M.call({ a: 'adm.token', pw: 'alef-pw', id: P('רותם').id }), 'not_found');
  err(M.call({ a: 'adm.remove', pw: 'alef-pw', id: P('גימל1').id }), 'not_found');
  err(M.call({ a: 'adm.person', pw: 'alef-pw', id: P('מ״מ ג׳').id, name: 'x', role: 'staff' }), 'not_found');
  err(M.call({ a: 'adm.token', pw: 'alef-pw', id: P('המ״פ').id }), 'shared');
  // the owner's password still works, and is not a commander's
  err(M.call({ a: 'adm.pw', pw: 'alef-pw', next: 'gimel-pw' }), 'pw_taken');

  // phases are separate: only ב׳ and ג׳ open the writing
  ok(M.call({ a: 'adm.phase', pw: PW, team: 'b', phase: 'writing' }));
  ok(M.call({ a: 'adm.phase', pw: 'gimel-pw', phase: 'writing' }));
  assert.equal(ok(call('אלף1', { a: 'me' })).phase, 'setup');
  const g = ok(call('רותם', { a: 'me' }));
  assert.equal(g.phase, 'writing');
  assert.deepEqual(g.team, { id: 'b', name: 'צוות ב׳' });
  assert.equal(g.people.length, 15);
  assert.ok(g.people.every(p => p.team === 'b'));
  assert.ok(!Object.values(g.names).some(n => /גימל|אלף|מ״מ ג׳/.test(n)));
  const g1 = ok(call('גימל1', { a: 'me' }));
  assert.deepEqual(g1.people.map(p => p.name), ['גימל2']);
  assert.equal(g1.title, 'צוות ג׳ נפרדים');
  // no writing across teams, even with a known id
  err(call('רותם', { a: 'save', to: P('גימל1').id, text: 'x' }), 'bad_target');
  err(call('גימל1', { a: 'save', to: P('רותם').id, text: 'x' }), 'bad_target');
  err(call('אלף1', { a: 'save', to: P('אלף2').id, text: 'x' }), 'closed');
  err(call('אלף1', { a: 'letter', text: 'x' }), 'closed');
  err(call('מ״מ ג׳', { a: 'save', to: P('רותם').id, text: 'x' }), 'bad_target');
  ok(call('גימל1', { a: 'save', to: P('גימל2').id, text: 'מגימל1' }));
  ok(call('רותם', { a: 'save', to: P('נדב').id, text: 'מרותם' }));

  // staff of three teams: one list, each trainee with its team and whether it is open
  const s = ok(call('המ״פ', { a: 'me' }));
  assert.equal(s.phase, 'writing');
  assert.deepEqual(s.teams.map(t => [t.id, t.phase]), [['a', 'setup'], ['b', 'writing'], ['c', 'writing']]);
  assert.equal(s.people.length, 18);              // 16 + 2: team א׳ has not started
  assert.ok(s.people.every(p => p.open));
  ok(call('המ״פ', { a: 'save', to: P('גימל2').id, text: 'מהמ״פ לגימל2' }));
  ok(call('המ״פ', { a: 'save', to: P('נדב').id, text: 'מהמ״פ לנדב' }));
  err(call('המ״פ', { a: 'save', to: P('אלף1').id, text: 'x' }), 'closed');
  ok(call('מ״מ ג׳', { a: 'save', to: P('גימל1').id, text: 'ממ״מ' }));

  // a commander sees their team's cards only, and its media only
  ok(call('גימל1', { a: 'up', kind: 'photo', mime: 'image/jpeg', data: Buffer.from('G').toString('base64') }));
  ok(call('רותם', { a: 'up', kind: 'photo', mime: 'image/jpeg', data: Buffer.from('B').toString('base64') }));
  const med = M.data().media, mid = n => Object.keys(med).find(k => med[k].owner === P(n).id);
  let CG = ok(M.call({ a: 'adm', pw: 'gimel-pw' }));
  assert.equal(CG.cards.length, 3);
  assert.ok(CG.cards.every(c => [P('גימל1').id, P('גימל2').id].includes(c.to)));
  assert.equal(CG.names[P('המ״פ').id], 'המ״פ');
  ok(M.call({ a: 'adm.media', pw: 'gimel-pw', id: mid('גימל1') }));
  err(M.call({ a: 'adm.media', pw: 'gimel-pw', id: mid('רותם') }), 'forbidden');
  ok(M.call({ a: 'adm.media', pw: PW, id: mid('רותם') }));
  const bCard = M.data().cards.find(c => c.to === P('נדב').id);
  err(M.call({ a: 'adm.hide', pw: 'gimel-pw', id: bCard.id, hidden: true }), 'not_found');

  // ג׳ closes its writing; ב׳ keeps writing; the staff member still writes to ב׳ but not ג׳
  M.fetched.length = 0;
  ok(M.call({ a: 'adm.phase', pw: 'gimel-pw', phase: 'viewing' }));
  assert.equal(ok(call('רותם', { a: 'me' })).phase, 'writing');
  const s2 = ok(call('המ״פ', { a: 'me' }));
  assert.equal(s2.people.find(p => p.name === 'גימל2').open, false);
  assert.equal(s2.people.find(p => p.name === 'נדב').open, true);
  err(call('המ״פ', { a: 'save', to: P('גימל2').id, text: 'שינוי' }), 'closed');
  err(call('המ״פ', { a: 'del', to: P('גימל2').id }), 'closed');
  ok(call('המ״פ', { a: 'save', to: P('נדב').id, text: 'שינוי' }));
  assert.equal(ok(call('מ״מ ג׳', { a: 'me' })).phase, 'viewing');
  err(call('מ״מ ג׳', { a: 'up', kind: 'photo', mime: 'image/jpeg', data: Buffer.from('G').toString('base64') }), 'closed');
  // ג׳ opens on its own schedule; ב׳ is untouched
  ok(M.call({ a: 'adm.rule', pw: 'gimel-pw', auto: true, time: '19:00', days: [0, 1, 2, 3, 4, 5, 6] }));
  assert.equal(M.data().teams.b.reveal.rule.time, '20:00');
  M.setNow(il(2026, 12, 21, 19, 1));
  const v1 = ok(call('גימל2', { a: 'me' }));
  assert.equal(v1.viewing.cards.length, 1);
  err(call('רותם', { a: 'open', id: 'x' }), 'closed');
  // a trainee of ב׳ cannot fetch media from ג׳ even when it is open there
  err(call('רותם', { a: 'media', id: mid('גימל1') }), 'forbidden');
  // the commander of ג׳ opens a card now: only ג׳ moves
  ok(M.call({ a: 'adm.open', pw: 'gimel-pw' }));
  assert.equal(M.data().teams.c.reveal.base.count, 2);
  assert.equal(M.data().teams.b.reveal.base.count, 0);
  // removing a shared staff member as a commander only takes them off that team
  ok(M.call({ a: 'adm.remove', pw: 'alef-pw', id: P('המ״פ').id }));
  const mp2 = M.data().people.find(p => p.name === 'המ״פ');
  assert.deepEqual(mp2.teams, ['b', 'c']);
  assert.equal(!!mp2.removed, false);
  assert.ok(!ok(M.call({ a: 'adm', pw: 'alef-pw' })).people.some(p => p.name === 'המ״פ'));
  // the owner can give them back, and sees every team
  S = ok(M.call({ a: 'adm.person', pw: PW, team: 'b', id: P('המ״פ').id, name: 'המ״פ', role: 'staff', teams: ['a', 'b', 'c'] }));
  assert.deepEqual(M.data().people.find(p => p.name === 'המ״פ').teams, ['a', 'b', 'c']);
  // deleting needs the team's name typed again, and the owner's password
  S = ok(M.call({ a: 'adm.team.add', pw: PW, name: 'טעות' }));
  err(M.call({ a: 'adm.team.del', pw: PW, team: S.scope.team }), 'confirm');
  err(M.call({ a: 'adm.team.del', pw: 'gimel-pw', team: 'c', confirm: 'צוות ג׳' }), 'forbidden');
  S = ok(M.call({ a: 'adm.team.del', pw: PW, team: S.scope.team, confirm: 'טעות' }));
  assert.deepEqual(S.teams.map(t => t.id), ['b', 'a', 'c']);
  // renaming
  S = ok(M.call({ a: 'adm.team.edit', pw: PW, team: 'c', name: 'צוות ג׳ המנצח' }));
  assert.equal(S.teams.find(t => t.id === 'c').name, 'צוות ג׳ המנצח');
  // a commander's password can be removed by the owner
  ok(M.call({ a: 'adm.team.pw', pw: PW, team: 'a', clear: true }));
  err(M.call({ a: 'adm', pw: 'alef-pw' }), 'unauthorized');
});

test('teams: notifications follow each team', () => {
  const M = loadServer();
  M.setNow(T0);
  M.ctx.setupNotifications();
  ok(M.call({ a: 'adm.claim', pw: PW }));
  ok(M.call({ a: 'adm.team.add', pw: PW, name: 'צוות ג׳' }));
  ok(M.call({ a: 'adm.people', pw: PW, team: 'a', names: 'ג1\nג2' }));
  const P = n => M.data().people.find(p => p.name === n);
  const ep = n => 'https://web.push.apple.com/Q' + n;
  ['רותם', 'נדב', 'ג1', 'ג2'].forEach((n, i) => ok(M.call({ a: 'push.sub', t: P(n).token, sub: { endpoint: ep(i) } })));
  M.fetched.length = 0;
  ok(M.call({ a: 'adm.phase', pw: PW, team: 'a', phase: 'writing' }));
  assert.deepEqual(M.fetched.map(x => x.url).sort(), [ep(2), ep(3)]);
  ok(M.call({ a: 'save', t: P('ג1').token, to: P('ג2').id, text: 'hi' }));
  err(M.call({ a: 'save', t: P('רותם').token, to: P('נדב').id, text: 'hi' }), 'closed');   // ב׳ has not opened
  M.fetched.length = 0;
  ok(M.call({ a: 'adm.phase', pw: PW, team: 'a', phase: 'viewing' }));
  assert.deepEqual(M.fetched.map(x => x.url), [ep(3)]);
  M.fetched.length = 0;
  M.setNow(il(2026, 12, 21, 20, 1));
  M.ctx.pushTick();
  assert.deepEqual(M.fetched.map(x => x.url), [ep(3)]);
  assert.match(ok(M.call({ a: 'note', t: P('ג2').token })).note.title, /קלף/);
  // a message from the owner while looking at ב׳ goes to ב׳ only
  M.fetched.length = 0;
  const v = ok(M.call({ a: 'adm.push', pw: PW, team: 'b', body: 'ב בלבד' }));
  assert.equal(v.sent, 2);
  assert.deepEqual(M.fetched.map(x => x.url).sort(), [ep(0), ep(1)]);
  assert.deepEqual(v.push.on.sort(), [P('רותם').id, P('נדב').id].sort());
});

test('teams: deleting a test team removes everything in it and nothing else', () => {
  const M = loadServer();
  M.setNow(T0);
  M.ctx.setupNotifications();
  ok(M.call({ a: 'adm.claim', pw: PW }));
  ok(M.call({ a: 'adm.team.add', pw: PW, name: 'בדיקה' }));
  ok(M.call({ a: 'adm.people', pw: PW, team: 'a', names: 'ט1\nט2' }));
  ok(M.call({ a: 'adm.person', pw: PW, team: 'a', name: 'סגל בדיקה', role: 'staff' }));
  ok(M.call({ a: 'adm.person', pw: PW, team: 'b', name: 'המ״פ', role: 'staff', teams: ['a', 'b'] }));
  const P = n => M.data().people.find(p => p.name === n);
  ok(M.call({ a: 'adm.phase', pw: PW, team: 'a', phase: 'writing' }));
  ok(M.call({ a: 'adm.phase', pw: PW, team: 'b', phase: 'writing' }));
  const up = ok(M.call({ a: 'up', t: P('ט1').token, kind: 'photo', mime: 'image/jpeg', data: Buffer.from('T').toString('base64') }));
  ok(M.call({ a: 'save', t: P('ט1').token, to: P('ט2').id, text: 'בדיקה', photos: [up.id] }));
  ok(M.call({ a: 'save', t: P('המ״פ').token, to: P('ט1').id, text: 'בדיקה' }));
  ok(M.call({ a: 'save', t: P('המ״פ').token, to: P('רותם').id, text: 'אמיתי' }));
  ok(M.call({ a: 'save', t: P('רותם').token, to: P('נדב').id, text: 'אמיתי' }));
  ok(M.call({ a: 'letter', t: P('ט2').token, text: 'פרטי' }));
  ok(M.call({ a: 'push.sub', t: P('ט2').token, sub: { endpoint: 'https://web.push.apple.com/QT2' } }));
  ok(M.call({ a: 'adm.phase', pw: PW, team: 'a', phase: 'viewing' }));
  const toks = [P('ט1').token, P('ט2').token, P('סגל בדיקה').token], t2 = P('ט2').id;
  assert.equal(M.data().push.subs[t2].length, 1);
  const S = ok(M.call({ a: 'adm.team.del', pw: PW, team: 'a', confirm: 'בדיקה' }));
  assert.deepEqual(S.teams.map(t => t.id), ['b']);
  const d = M.data();
  assert.equal(d.people.length, 17);
  assert.deepEqual(d.people.find(p => p.name === 'המ״פ').teams, ['b']);
  assert.deepEqual(d.cards.map(c => c.text).sort(), ['אמיתי', 'אמיתי']);
  assert.ok(M.files.get(up.id).trashed && !d.media[up.id]);
  assert.equal(Object.keys(d.letters).length, 0);
  assert.equal(d.push.subs[t2], undefined);
  toks.forEach(t => err(M.call({ a: 'me', t }), 'unauthorized'));
  assert.equal(ok(M.call({ a: 'me', t: P('רותם').token })).phase, 'writing');
  err(M.call({ a: 'adm.team.del', pw: PW, team: 'b', confirm: 'צוות ב׳' }), 'last_team');
});

test('end date: cards spread over daytime hours until the end; the letter opens last for everyone', () => {
  const M = loadServer();
  M.setNow(il(2026, 12, 21, 10, 0));                       // Monday 10:00
  M.ctx.setupNotifications();
  ok(M.call({ a: 'adm.claim', pw: PW }));
  const P = n => M.data().people.find(p => p.name === n);
  ok(M.call({ a: 'adm.phase', pw: PW, phase: 'writing' }));
  // נדב gets 6 cards, שקד 2; both write a letter; עמית writes none and gets one card
  ['רותם', 'שקד', 'עמית', 'יואב', 'אלון', 'הראל'].forEach(n => ok(M.call({ a: 'save', t: P(n).token, to: P('נדב').id, text: 'ל' + n })));
  ['רותם', 'נדב'].forEach(n => ok(M.call({ a: 'save', t: P(n).token, to: P('שקד').id, text: 'x' })));
  ok(M.call({ a: 'save', t: P('נדב').token, to: P('עמית').id, text: 'x' }));
  ok(M.call({ a: 'letter', t: P('נדב').token, text: 'לי' }));
  ok(M.call({ a: 'letter', t: P('שקד').token, text: 'לי' }));
  // the end: Thursday 24.12 at 20:00, opening only between 09:00 and 21:00
  const end = il(2026, 12, 24, 20, 0);
  err(M.call({ a: 'adm.rule', pw: PW, mode: 'end', end, from: '21:00', to: '09:00' }), 'bad_time');
  let A2 = ok(M.call({ a: 'adm.rule', pw: PW, mode: 'end', end, from: '09:00', to: '21:00' }));
  assert.ok(A2.caps.includes('end'));
  assert.equal(A2.reveal.rule.mode, 'end');
  assert.equal(A2.reveal.rule.time, '20:00');                  // the daily settings are kept
  M.setNow(il(2026, 12, 21, 12, 0));
  A2 = ok(M.call({ a: 'adm.phase', pw: PW, phase: 'viewing' }));
  assert.equal(A2.reveal.N, 7);                                 // 6 cards + the letter
  const o = A2.order;
  assert.deepEqual(o[P('נדב').id].slice(6), ['L']);
  assert.equal(o[P('שקד').id].length, 7);
  assert.equal(o[P('שקד').id][6], 'L');
  assert.equal(o[P('שקד').id].filter(x => x !== '-' && x !== 'L').length, 2);
  assert.equal(o[P('שקד').id][0] !== '-', true);              // the first round brings something
  assert.equal(o[P('עמית').id].filter(x => x !== '-').length, 1);
  assert.equal(A2.reveal.per[P('שקד').id].total, 3);
  // 7 moments, all in daytime, evenly spread, the last at the end
  const pr = A2.reveal.projection;
  assert.equal(pr.length, 7);
  assert.equal(pr[6], end);
  pr.forEach(x => { const h = (new Date(x).getUTCHours() + 2) % 24; assert.ok(h >= 9 && h <= 21, 'daytime ' + h); });
  for (let i = 1; i < 7; i++) assert.ok(pr[i] > pr[i - 1]);
  // שקד: the countdown skips her empty rounds
  const s0 = ok(M.call({ a: 'me', t: P('שקד').token })).viewing;
  assert.equal(s0.total, 3);
  assert.equal(s0.next, pr[0]);
  M.setNow(pr[0]);
  const s1 = ok(M.call({ a: 'me', t: P('שקד').token })).viewing;
  assert.equal(s1.cards.length, 1);
  const nextReal = o[P('שקד').id].findIndex((x, i) => i > 0 && x !== '-');
  assert.equal(s1.next, pr[nextReal]);
  // nothing at night: between rounds no card opens
  M.setNow(pr[5] + 60000);
  const n5 = ok(M.call({ a: 'me', t: P('נדב').token })).viewing;
  assert.equal(n5.cards.length, 6);
  assert.ok(!n5.cards.some(c => c.id === 'L'));
  // the end: the letter for both of them
  M.setNow(end);
  assert.equal(ok(M.call({ a: 'me', t: P('נדב').token })).viewing.cards.slice(-1)[0].id, 'L');
  const sd = ok(M.call({ a: 'me', t: P('שקד').token })).viewing;
  assert.equal(sd.cards.length, 3);
  assert.equal(sd.cards[2].id, 'L');
  assert.equal(sd.remaining, 0);
  // notifications only for those who got something on a round
  M.fetched.length = 0;
  M.ctx.pushTick();
  ok(M.call({ a: 'push.sub', t: P('עמית').token, sub: { endpoint: 'https://web.push.apple.com/Qamit' } }));
});

test('end date: moving the end re-spreads only what has not opened; an end in the past opens the rest', () => {
  const M = loadServer();
  M.setNow(il(2026, 12, 21, 10, 0));
  ok(M.call({ a: 'adm.claim', pw: PW }));
  const P = n => M.data().people.find(p => p.name === n);
  ok(M.call({ a: 'adm.phase', pw: PW, phase: 'writing' }));
  ['רותם', 'שקד', 'עמית', 'יואב'].forEach(n => ok(M.call({ a: 'save', t: P(n).token, to: P('נדב').id, text: n })));
  ok(M.call({ a: 'adm.rule', pw: PW, mode: 'end', end: il(2026, 12, 31, 20, 0), from: '08:00', to: '22:00' }));
  ok(M.call({ a: 'adm.phase', pw: PW, phase: 'viewing' }));
  ok(M.call({ a: 'adm.open', pw: PW }));                      // one now, by hand
  let A2 = ok(M.call({ a: 'adm', pw: PW }));
  assert.equal(A2.reveal.count, 1);
  assert.equal(A2.reveal.projection.length, 3);
  A2 = ok(M.call({ a: 'adm.rule', pw: PW, mode: 'end', end: il(2026, 12, 22, 22, 0), from: '08:00', to: '22:00' }));
  assert.equal(A2.reveal.count, 1);
  assert.equal(A2.reveal.projection.length, 3);
  assert.equal(A2.reveal.projection[2], il(2026, 12, 22, 22, 0));
  A2 = ok(M.call({ a: 'adm.rule', pw: PW, mode: 'end', end: il(2026, 12, 20, 22, 0), from: '08:00', to: '22:00' }));
  M.setNow(il(2026, 12, 21, 10, 1));
  assert.equal(ok(M.call({ a: 'adm', pw: PW })).reveal.count, 4);
  // back to a daily hour keeps working
  A2 = ok(M.call({ a: 'adm.rule', pw: PW, auto: true, time: '20:00', days: [0, 1, 2, 3, 4, 5, 6] }));
  assert.equal(A2.reveal.rule.mode, 'daily');
  assert.equal(A2.reveal.rule.from, '08:00');
});

test('a reminder goes only to the people chosen', () => {
  const M = loadServer();
  M.setNow(T0);
  M.ctx.setupNotifications();
  ok(M.call({ a: 'adm.claim', pw: PW }));
  const P = n => M.data().people.find(p => p.name === n);
  ['רותם', 'נדב', 'שקד'].forEach((n, i) => ok(M.call({ a: 'push.sub', t: P(n).token, sub: { endpoint: 'https://web.push.apple.com/R' + i } })));
  M.fetched.length = 0;
  const v = ok(M.call({ a: 'adm.push', pw: PW, body: 'מכתב לעצמך 🙏', ids: [P('נדב').id, P('שקד').id] }));
  assert.equal(v.sent, 2);
  assert.deepEqual(M.fetched.map(x => x.url).sort(), ['https://web.push.apple.com/R1', 'https://web.push.apple.com/R2']);
});

test('a busy lock answers "busy" rather than crashing', () => {
  const S4 = loadServer({ lockBusy: true });
  err(S4.call({ a: 'adm.claim', pw: PW }), 'busy');
});

console.log(`\n${passed} passed${process.exitCode ? ', some FAILED' : ''}`);
