// End-to-end walk through the site on an iPhone-sized screen, against dev/server.js.
// node dev/e2e.js <outdir>   (the server must be running on :8787)
const { chromium, devices } = require('playwright');
const fs = require('fs');
const path = require('path');

const BASE = 'http://localhost:8787/';
const OUT = process.argv[2] || '/tmp/tbf-shots';
fs.mkdirSync(OUT, { recursive: true });
const PW = 'team-b-1';

const call = async q => (await fetch(BASE + 'api', { method: 'POST', body: JSON.stringify(q) })).json();
const get = async p => (await fetch(BASE + p)).json();
const il = (y, m, d, hh, mm) => Date.UTC(y, m - 1, d, hh - 2, mm); // Israel winter time

const TEXTS = [
  'אחי, אין לי מספיק מילים. מהיום הראשון בשטח ידעתי שאפשר לסמוך עליך בעיניים עצומות.\nזוכר את הלילה ההוא בניווט, כשהכול נרטב והמפה נקרעה? צחקת כל הדרך, ובזכותך הגענו.\nתמשיך להיות בדיוק מי שאתה. מחכה לראות לאן תגיע 💛',
  'תודה על כל הפעמים שחיפית עליי בלי שביקשתי. שמת לב לדברים שאף אחד לא ראה.',
  'סליחה על השבוע השלישי. הייתי עייף ועצבני ויצא עליך. למדתי ממך מה זה סבלנות.',
  'ברכה קטנה: שתמיד יהיה לך את הקפה של הבוקר ואת החיוך של הערב. היה כבוד לחלוק איתך אוהל.',
  'זיכרון: המסע האחרון, הקילומטר האחרון, כשלקחת לי את האלונקה בלי להגיד מילה. לא אשכח.',
  'יא מלך. פשוט יא מלך.',
  'אתה מהאנשים שמשאירים חותם. כל שיחה איתך בשמירה הייתה שווה את השינה שהפסדתי 😅\nבהצלחה בהמשך, ובוא לבקר.',
  'Dear friend, תודה על הכול. you made this course better.'
];

(async () => {
  await fetch(BASE + '__reset');
  await fetch(BASE + '__time?at=' + il(2026, 12, 21, 10, 0));
  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });

  // sample photos
  const shot = await browser.newPage({ viewport: { width: 900, height: 600 } });
  const photos = [];
  for (const [i, [a, b, w, h]] of [['#f6b26b', '#6d9eeb', 900, 600], ['#93c47d', '#ffd966', 600, 800], ['#c27ba0', '#76a5af', 800, 800]].entries()) {
    await shot.setViewportSize({ width: w, height: h });
    await shot.setContent(`<body style="margin:0;height:100vh;background:linear-gradient(135deg,${a},${b});display:grid;place-items:center;font:700 64px sans-serif;color:#fff">📸 ${i + 1}</body>`);
    const f = path.join(OUT, `photo${i + 1}.jpg`);
    await shot.screenshot({ path: f, type: 'jpeg', quality: 85 });
    photos.push(f);
  }
  await shot.close();

  const ctx = await browser.newContext({ ...devices['iPhone 14'], locale: 'he-IL', timezoneId: 'Asia/Jerusalem' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  const snap = async name => { await page.waitForTimeout(450); await page.screenshot({ path: path.join(OUT, name + '.png'), fullPage: true }); };

  // ---- admin: first visit sets the password
  await page.goto(BASE + '#admin');
  await page.waitForSelector('#apw2');
  await snap('01-admin-claim');
  await page.fill('#apw', PW);
  await page.fill('#apw2', PW);
  await page.click('[data-act="aClaim"]');
  await page.waitForSelector('.steps');
  await snap('02-admin-overview-setup');
  await page.click('[data-tab="people"]');
  await snap('03-admin-people');
  // add a staff member
  await page.fill('#nName', 'המ״פ');
  await page.click('[data-act="aAdd"]');
  await page.waitForTimeout(400);
  await page.click('[data-tab="ov"]');
  page.once('dialog', d => d.accept());
  await page.click('[data-act="aPhase"][data-p="writing"]');
  await page.waitForTimeout(500);
  await snap('04-admin-overview-writing');

  const data = await get('__data');
  const P = Object.fromEntries(data.people.map(p => [p.name, p]));
  const tok = n => P[n].token;

  // ---- seed: most people write to נדב and to each other
  const names = data.people.filter(p => p.role === 'trainee').map(p => p.name);
  let k = 0;
  for (const from of names.concat(['המ״פ'])) {
    for (const to of names) {
      if (from === to || from === 'רותם') continue;
      if ((names.indexOf(from) + names.indexOf(to)) % 5 === 0 && to !== 'נדב') continue; // leave some gaps
      if (to !== 'נדב' && Math.random() < 0.35) continue;
      await call({ a: 'save', t: tok(from), to: P[to].id, text: TEXTS[k++ % TEXTS.length] });
    }
  }
  await call({ a: 'letter', t: tok('נדב'), text: 'היי נדב של עוד כמה שנים.\nתזכור את הלילות בשטח, את החבר׳ה, ואת התחושה שאפשר יותר ממה שחשבת.\nאל תשכח להתקשר לחבר׳ה.' });

  // ---- trainee רותם writes through the screen
  await page.goto(BASE + '?u=' + tok('רותם'));
  await page.waitForSelector('html[data-loaded]');
  await page.waitForSelector('.people');
  await snap('05-trainee-write');
  await page.click(`[data-act="compose"][data-id="${P['נדב'].id}"]`);
  await page.waitForSelector('#ctext');
  await page.waitForTimeout(500);
  await page.fill('#ctext', 'נדב יקר,\nאין דרך לסכם את מה שעברנו במשפט אחד, אז רק אגיד תודה.\nעל הסבלנות, על הצחוקים בשמירות, ועל זה שתמיד היית שם כשהיה קשה.\n\nבהצלחה בכל מה שתבחר, אחי. אתה תעשה דברים גדולים 💪');
  await page.setInputFiles('#pickPhoto', photos.slice(0, 2));
  await page.waitForSelector('.thumb:not(:has(.spin))', { timeout: 10000 });
  await page.waitForFunction(() => !document.querySelector('.thumb .spin'), null, { timeout: 15000 });
  await page.click('[data-act="cRec"]');
  await page.waitForTimeout(2600);
  await snap('06-composer-recording');
  await page.click('[data-act="cRecStop"]');
  await page.waitForFunction(() => document.querySelector('.recbox .player') && !document.querySelector('.recbox .spinner'), null, { timeout: 15000 });
  await snap('07-composer-filled');
  await page.click('[data-act="cSave"]');
  await page.waitForSelector('.sheet', { state: 'detached' });
  await snap('08-trainee-write-after');
  // a second, short card
  await page.click(`[data-act="compose"][data-id="${P['שקד'].id}"]`);
  await page.waitForSelector('#ctext');
  await page.fill('#ctext', 'שקד, היה כבוד. נתראה באזרחות 🍻');
  await page.setInputFiles('#pickPhoto', photos.slice(2, 3));
  await page.waitForFunction(() => document.querySelector('.thumb') && !document.querySelector('.thumb .spin'), null, { timeout: 15000 });
  await page.click('[data-act="cSave"]');
  await page.waitForSelector('.sheet', { state: 'detached' });

  // ---- נדב's letter screen
  await page.goto(BASE + '?u=' + tok('נדב'));
  await page.waitForSelector('html[data-loaded]');
  await page.waitForSelector('.people');
  await page.click('[data-tab="letter"]');
  await snap('09-trainee-letter');

  // ---- admin views
  await page.goto(BASE + '#admin');
  await page.waitForSelector('.steps');
  await page.click(`[data-act="aToggle"][data-id="${P['יואב'].id}"]`);
  await snap('10-admin-overview-full');
  await page.click('[data-tab="cards"]');
  await page.click(`[data-act="aSel"][data-id="${P['נדב'].id}"]`);
  await page.waitForTimeout(800);
  await snap('11-admin-cards');
  await page.click('[data-tab="sched"]');
  await snap('12-admin-sched-writing');

  // ---- close writing → viewing
  await page.click('[data-tab="ov"]');
  page.once('dialog', d => d.accept());
  await page.click('[data-act="aPhase"][data-p="viewing"]');
  await page.waitForTimeout(600);
  await snap('13-admin-viewing');

  // ---- נדב: nothing open yet
  await page.goto(BASE + '?u=' + tok('נדב'));
  await page.waitForSelector('html[data-loaded]');
  await page.waitForSelector('.waiting');
  await snap('14-trainee-waiting-first');

  // 20:00 → first card
  await fetch(BASE + '__time?at=' + il(2026, 12, 21, 20, 0, 5));
  await page.reload();
  await page.waitForSelector('html[data-loaded]');
  await page.waitForSelector('.flip');
  await snap('15-trainee-stage');
  await page.click('.flip', { force: true });
  await page.waitForTimeout(700);
  await page.screenshot({ path: path.join(OUT, '16-trainee-flipping.png') });
  await page.waitForSelector('.reader', { timeout: 6000 });
  await snap('17-trainee-reader');
  await page.click('.reader .heart');
  await page.fill('.reader .thanks input', 'תודה אחי ❤️');
  await page.click('.reader [data-act="reply"]');
  await page.waitForTimeout(600);
  await snap('18-trainee-reader-thanked');

  // make sure רותם's card is among the open ones: open rounds until it is
  let V;
  for (let i = 0; i < 20; i++) {
    V = (await call({ a: 'me', t: tok('נדב') })).viewing;
    if (V.cards.some(c => c.fromName === 'רותם') || !V.remaining) break;
    await call({ a: 'adm.open', pw: PW });
  }
  await page.reload();
  await page.waitForSelector('html[data-loaded]');
  await page.waitForSelector('.stage, .waiting, .celebrate');
  await snap('19-trainee-stage-many');
  // open all waiting ones
  for (let i = 0; i < 30; i++) {
    const f = await page.$('.flip');
    if (!f) break;
    await f.click({ force: true });
    await page.waitForSelector('.reader', { timeout: 6000 });
    const more = await page.$('[data-act="nextSealed"]');
    if (more) await more.click(); else break;
  }
  await snap('20-trainee-after-opening');
  await page.click('[data-tab="mine"]');
  await snap('21-trainee-mine');
  const grossCard = await page.$('.mini.paper >> text=רותם');
  if (grossCard) {
    await grossCard.click();
    await page.waitForSelector('.sheet .reader');
    await page.waitForTimeout(1500);
    await page.screenshot({ path: path.join(OUT, '22-trainee-read-sheet.png') });
    await page.click('.sheet .heart');
    await page.fill('.sheet .thanks input', 'תודה רותם, אתה אח 🙏');
    await page.click('.sheet [data-act="reply"]');
    await page.waitForTimeout(800);
    await page.click('.sheet [data-act="closeSheet"]');
    await page.waitForTimeout(500);
  }
  await page.click('[data-tab="wrote"]');
  await snap('23-trainee-wrote');

  // רותם sees the heart
  await page.goto(BASE + '?u=' + tok('רותם'));
  await page.waitForSelector('html[data-loaded]');
  await page.waitForSelector('[data-tab="wrote"]');
  await page.click('[data-tab="wrote"]');
  await snap('24-writer-sees-thanks');

  // ---- open everything, then the PDF
  for (let i = 0; i < 30; i++) { const r = await call({ a: 'adm.open', pw: PW }); if (!r.ok) break; }
  await page.goto(BASE + '?u=' + tok('נדב'));
  await page.waitForSelector('html[data-loaded]');
  await page.waitForSelector('[data-tab="today"]');
  for (let i = 0; i < 30; i++) {
    const f = await page.$('.flip');
    if (!f) break;
    await f.click({ force: true });
    await page.waitForSelector('.reader', { timeout: 6000 });
    const more = await page.$('[data-act="nextSealed"]');
    if (more) await more.click(); else break;
  }
  await snap('25-trainee-letter-opened');
  await page.click('[data-tab="today"]');
  await page.waitForSelector('.celebrate');
  await snap('26-trainee-done');
  await page.click('[data-act="pdfMake"]');
  await page.waitForSelector('[data-act="pdfSave"]', { timeout: 60000 });
  const dl = page.waitForEvent('download');
  await page.click('[data-act="pdfSave"]');
  const d = await dl;
  const pdfPath = path.join(OUT, 'malul.pdf');
  await d.saveAs(pdfPath);
  console.log('pdf', fs.statSync(pdfPath).size, 'bytes');

  // admin schedule during viewing
  await page.goto(BASE + '#admin');
  await page.waitForSelector('.steps');
  await page.click('[data-tab="sched"]');
  await snap('27-admin-sched-viewing');

  console.log(errors.length ? 'ERRORS:\n' + errors.join('\n') : 'no page errors');
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
