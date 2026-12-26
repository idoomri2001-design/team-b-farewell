'use strict';
/*
 * The keepsake PDF, made in the phone: every page is drawn on a canvas (so Hebrew and
 * emoji come out exactly as on screen) and the pages are packed into a small PDF by hand.
 */
const Pdf = (() => {
  const W = 1240, H = 1754, M = 130;           // A4 at 150 dpi
  const SERIF = '"Frank Ruhl Libre", Georgia, serif';
  const SANS = 'Heebo, "Arial Hebrew", Arial, sans-serif';
  const NAVY = '#1b2244', INK = '#1b2336', MUTE = '#7a869a', GOLD = '#4f7fb8';
  const BOTTOM = H - 165;

  async function fontsReady() {
    if (!document.fonts || !document.fonts.load) return;
    const s = 'אבגדה abc 123';
    await Promise.all([`400 40px ${SERIF}`, `700 40px ${SERIF}`, `400 30px ${SANS}`, `600 30px ${SANS}`, `800 30px ${SANS}`]
      .map(f => document.fonts.load(f, s).catch(() => {})));
  }

  function canvas() {
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const x = c.getContext('2d');
    x.direction = 'rtl';
    x.textBaseline = 'alphabetic';
    return [c, x];
  }

  function rr(x, a, b, w, h, r) {
    x.beginPath();
    x.moveTo(a + r, b);
    x.arcTo(a + w, b, a + w, b + h, r);
    x.arcTo(a + w, b + h, a, b + h, r);
    x.arcTo(a, b + h, a, b, r);
    x.arcTo(a, b, a + w, b, r);
    x.closePath();
  }

  function star(x, cx, cy, r) {
    x.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4 - Math.PI / 2, d = i % 2 ? r * 0.3 : r;
      x.lineTo(cx + Math.cos(a) * d, cy + Math.sin(a) * d);
    }
    x.closePath();
    x.fill();
  }

  function divider(x, y, w = 420, color = GOLD) {
    const g = x.createLinearGradient(W / 2 - w / 2, 0, W / 2 + w / 2, 0);
    g.addColorStop(0, 'rgba(79,127,184,0)');
    g.addColorStop(0.5, 'rgba(79,127,184,.75)');
    g.addColorStop(1, 'rgba(79,127,184,0)');
    x.fillStyle = g;
    x.fillRect(W / 2 - w / 2, y - 1, w / 2 - 26, 2);
    x.fillRect(W / 2 + 26, y - 1, w / 2 - 26, 2);
    x.fillStyle = color;
    star(x, W / 2, y, 13);
  }

  function paper(x) {
    const g = x.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#fbfcfe');
    g.addColorStop(1, '#e9eff7');
    x.fillStyle = g;
    x.fillRect(0, 0, W, H);
    x.lineWidth = 2.5;
    x.strokeStyle = 'rgba(79,127,184,.55)';
    rr(x, 52, 52, W - 104, H - 104, 28);
    x.stroke();
    x.lineWidth = 1.5;
    x.strokeStyle = 'rgba(79,127,184,.28)';
    rr(x, 68, 68, W - 136, H - 136, 20);
    x.stroke();
    x.fillStyle = 'rgba(79,127,184,.8)';
    [[96, 96], [W - 96, 96], [96, H - 96], [W - 96, H - 96]].forEach(([a, b]) => star(x, a, b, 11));
  }

  function footer(x, meta, n) {
    x.textAlign = 'center';
    x.fillStyle = MUTE;
    x.font = `400 23px ${SANS}`;
    x.fillText(`${meta.foot || meta.title} · ${meta.name}`, W / 2, H - 112);
    x.fillStyle = GOLD;
    x.font = `600 22px ${SANS}`;
    x.fillText(String(n), W / 2, H - 80);
  }

  function fitFont(x, text, weight, size, family, maxW) {
    let s = size;
    x.font = `${weight} ${s}px ${family}`;
    while (s > 30 && x.measureText(text).width > maxW) { s -= 4; x.font = `${weight} ${s}px ${family}`; }
    return s;
  }

  function wrap(x, text, maxW) {
    const out = [];
    String(text || '').replace(/\r\n?/g, '\n').split('\n').forEach(par => {
      if (!par.trim()) { out.push(''); return; }
      let line = '';
      par.split(' ').forEach(w => {
        const t = line ? line + ' ' + w : w;
        if (x.measureText(t).width <= maxW) { line = t; return; }
        if (line) out.push(line);
        if (x.measureText(w).width <= maxW) { line = w; return; }
        let part = '';
        Array.from(w).forEach(ch => {
          if (part && x.measureText(part + ch).width > maxW) { out.push(part); part = ch; } else part += ch;
        });
        line = part;
      });
      out.push(line);
    });
    while (out.length && !out[0]) out.shift();
    while (out.length && !out[out.length - 1]) out.pop();
    return out.filter((l, i, a) => l || a[i - 1]);   // at most one blank line in a row
  }

  const dateHe = ms => new Intl.DateTimeFormat('he-IL', { timeZone: 'Asia/Jerusalem', day: 'numeric', month: 'numeric', year: 'numeric' }).format(new Date(ms));

  function darkBg(x) {
    const g = x.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, '#1c4e80');
    g.addColorStop(0.55, '#1a245c');
    g.addColorStop(1, '#2e1654');
    x.fillStyle = g;
    x.fillRect(0, 0, W, H);
    const rg = x.createRadialGradient(W / 2, 520, 40, W / 2, 520, 900);
    rg.addColorStop(0, 'rgba(110,160,255,.32)');
    rg.addColorStop(1, 'rgba(110,160,255,0)');
    x.fillStyle = rg;
    x.fillRect(0, 0, W, H);
    x.save();
    x.strokeStyle = 'rgba(200,225,255,.045)';
    x.lineWidth = 1.5;
    for (let i = -H; i < W + H; i += 36) {
      x.beginPath(); x.moveTo(i, 0); x.lineTo(i + H, H); x.stroke();
      x.beginPath(); x.moveTo(i, H); x.lineTo(i + H, 0); x.stroke();
    }
    x.restore();
    x.lineWidth = 3;
    x.strokeStyle = 'rgba(210,228,255,.5)';
    rr(x, 52, 52, W - 104, H - 104, 30);
    x.stroke();
    x.lineWidth = 1.5;
    x.strokeStyle = 'rgba(210,228,255,.22)';
    rr(x, 72, 72, W - 144, H - 144, 22);
    x.stroke();
    x.fillStyle = 'rgba(210,228,255,.75)';
    [[104, 104], [W - 104, 104], [104, H - 104], [W - 104, H - 104]].forEach(([a, b]) => star(x, a, b, 13));
  }

  // The team photo, whole (nobody cut out of the frame), right after the cover.
  function teamPage(x, img, team, title) {
    darkBg(x);
    // the photo whole (nobody cut out of the frame), the words above it, the two centred on the page together
    const bw = W - 2 * (M - 20), bh = 1100;
    const k = Math.min(bw / img.width, bh / img.height), dw = img.width * k, dh = img.height * k;
    const top = Math.round((H - (260 + dh)) / 2), dx = (W - dw) / 2, dy = top + 260;
    x.textAlign = 'center';
    x.fillStyle = '#ffffff';
    fitFont(x, team, 700, 84, SERIF, W - 2 * M);
    x.fillText(team, W / 2, top + 70);
    x.fillStyle = 'rgba(214,230,252,.75)';
    x.font = `500 40px ${SANS}`;
    x.fillText(title, W / 2, top + 140);
    divider(x, top + 196, 400, '#cfe3ff');
    x.save();
    x.shadowColor = 'rgba(0,0,0,.5)'; x.shadowBlur = 40; x.shadowOffsetY = 14;
    x.fillStyle = '#e9eff7';
    rr(x, dx - 14, dy - 14, dw + 28, dh + 28, 24);
    x.fill();
    x.restore();
    x.save();
    rr(x, dx, dy, dw, dh, 14);
    x.clip();
    x.drawImage(img, dx, dy, dw, dh);
    x.restore();
  }



  function coverPage(x, meta) {
    darkBg(x);

    // the two emblems with the motto between them
    if (meta.emblems) {
      const [iaf, course] = meta.emblems, eh = 150, ey = 150;
      x.save();
      x.shadowColor = 'rgba(0,0,0,.45)'; x.shadowBlur = 22; x.shadowOffsetY = 8;
      if (iaf) { const ew = eh * iaf.width / iaf.height; x.drawImage(iaf, W - 150 - ew, ey, ew, eh); }
      if (course) { const ew = eh * course.width / course.height; x.drawImage(course, 150, ey, ew, eh); }
      x.restore();
      x.textAlign = 'center';
      x.fillStyle = '#e4ecfa';
      fitFont(x, '״הדואג לדורות – מחנך אנשים״', 700, 40, SANS, W - 2 * 150 - 2 * eh - 40);
      x.fillText('״הדואג לדורות – מחנך אנשים״', W / 2, ey + eh / 2 + 14);
    }

    // the pin: the silver bird, glowing
    if (meta.bird) {
      const bw = 680, bh = bw * meta.bird.height / meta.bird.width;
      x.save();
      x.shadowColor = 'rgba(140,200,255,.65)'; x.shadowBlur = 60;
      x.drawImage(meta.bird, (W - bw) / 2, 610 - bh / 2, bw, bh);
      x.restore();
    }

    const tg = x.createLinearGradient(0, 860, 0, 980);
    tg.addColorStop(0, '#ffffff'); tg.addColorStop(1, '#a9cdf5');
    x.fillStyle = tg;
    fitFont(x, meta.title, 700, 110, SERIF, W - 2 * M);
    x.fillText(meta.title, W / 2, 960);
    // the team under the course, then the name alone
    if (meta.team) {
      x.fillStyle = 'rgba(214,230,252,.85)';
      fitFont(x, meta.team, 600, 42, SANS, W - 2 * M);
      x.fillText(meta.team, W / 2, 1040);
    }
    x.fillStyle = '#ffffff';
    fitFont(x, meta.name, 700, 100, SANS, W - 2 * M);
    x.fillText(meta.name, W / 2, meta.team ? 1172 : 1100);
    divider(x, 1236, 460, '#cfe3ff');
    // dates read left to right: start – end
    if (meta.range) { x.save(); x.direction = 'ltr'; x.font = `400 32px ${SANS}`; x.fillStyle = 'rgba(214,230,252,.7)'; x.fillText(meta.range, W / 2, 1298); x.restore(); }
    // the course's line of poetry, low on the cover
    if (meta.quote) {
      const q = meta.quote, y0 = 1460, lh = 66;
      x.fillStyle = 'rgba(210,228,255,.45)';
      star(x, W / 2, y0 - 78, 9);
      x.fillStyle = 'rgba(236,243,255,.92)';
      q.lines.forEach((l, i) => { fitFont(x, l, 400, 44, SERIF, W - 2 * M - 40); x.fillText(l, W / 2, y0 + i * lh); });
      if (q.by) { x.fillStyle = 'rgba(214,230,252,.6)'; x.font = `400 26px ${SANS}`; x.fillText(q.by, W / 2, y0 + q.lines.length * lh + 6); }
    }
  }

  function fillCover(x, img, dx, dy, dw, dh, r) {
    x.save();
    rr(x, dx, dy, dw, dh, r);
    x.clip();
    const s = Math.max(dw / img.width, dh / img.height), sw = dw / s, sh = dh / s;
    x.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, dx, dy, dw, dh);
    x.restore();
  }
  function framed(x, img, dx, dy, dw, dh) {
    x.save();
    x.shadowColor = 'rgba(80,55,15,.28)'; x.shadowBlur = 26; x.shadowOffsetY = 10;
    x.fillStyle = '#ffffff';
    rr(x, dx - 12, dy - 12, dw + 24, dh + 24, 18);
    x.fill();
    x.restore();
    fillCover(x, img, dx, dy, dw, dh, 10);
  }
  function photos(x, imgs, top, avail) {
    const L = M + 12, full = W - 2 * M - 24, gap = 40;
    if (imgs.length === 1) {
      const im = imgs[0], asp = Math.min(1.8, Math.max(0.62, im.width / im.height));
      let w = full, h = w / asp;
      if (h > avail) { h = avail; w = h * asp; }
      framed(x, im, L + (full - w) / 2, top, w, h);
      return;
    }
    if (imgs.length === 2) {
      const w = (full - gap) / 2, h = Math.min(avail, w * 1.25);
      imgs.forEach((im, i) => framed(x, im, L + i * (w + gap), top, w, h));
      return;
    }
    let h1 = full * 0.58, w2 = (full - gap) / 2, h2 = w2 * 0.85;
    const tot = h1 + gap + h2;
    if (tot > avail) { const k = (avail - gap) / (h1 + h2); h1 *= k; h2 *= k; }
    framed(x, imgs[0], L, top, full, h1);
    framed(x, imgs[1], L, top + h1 + gap, w2, h2);
    framed(x, imgs[2], L + w2 + gap, top + h1 + gap, w2, h2);
  }

  async function bitmap(blob) {
    if (typeof createImageBitmap === 'function') { try { return await createImageBitmap(blob); } catch (e) { /* fall back */ } }
    const url = URL.createObjectURL(blob);
    try {
      return await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    } finally { setTimeout(() => URL.revokeObjectURL(url), 5000); }
  }

  function toJpeg(c) {
    return new Promise((res, rej) => c.toBlob(b => {
      if (!b) return rej(new Error('jpeg'));
      b.arrayBuffer().then(ab => { const w = c.width, h = c.height; c.width = 1; c.height = 1; res({ bytes: new Uint8Array(ab), w, h }); }, rej);
    }, 'image/jpeg', 0.88));
  }

  // One card: a header, the text over as many pages as it needs, then the photos.
  async function cardPages(o, meta, emit) {
    let [c, x] = canvas();
    paper(x);
    x.textAlign = 'center';
    x.fillStyle = GOLD;
    x.font = `600 26px ${SANS}`;
    if (o.kicker) x.fillText(o.kicker, W / 2, 182);
    x.fillStyle = MUTE;
    x.font = `400 30px ${SANS}`;
    x.fillText(o.label, W / 2, 252);
    x.fillStyle = NAVY;
    fitFont(x, o.title, 700, 80, SERIF, W - 2 * M);
    x.fillText(o.title, W / 2, 344);
    let y = 372;
    if (o.note) { x.font = `400 25px ${SANS}`; x.fillStyle = MUTE; x.fillText(o.note, W / 2, y + 34); y += 46; }
    divider(x, y + 34);
    y += 84;

    // Long text flows from the top; a short note with no photos is set larger and centred, like a greeting card.
    const AREA = W - 2 * M - 10;
    let size = 40, LH = 70, align = 'right';
    x.font = `400 ${size}px ${SERIF}`;
    let lines = wrap(x, o.text, AREA);
    if (!(o.imgs && o.imgs.length) && lines.length && lines.length <= 7) {
      x.font = `400 52px ${SERIF}`;
      const big = wrap(x, o.text, AREA - 80);
      if (big.length <= 9) {
        lines = big; size = 52; LH = 88; align = 'center';
        const block = big.reduce((h, ln) => h + (ln ? LH : Math.round(LH * 0.55)), 0);
        y = Math.max(y, Math.round(y + (BOTTOM - y - block) / 2 - 60));
      }
    }
    const cont = async label => {
      await emit(c, x);
      [c, x] = canvas();
      paper(x);
      x.textAlign = 'center';
      x.fillStyle = GOLD;
      x.font = `600 26px ${SANS}`;
      x.fillText(`${o.title} · ${label}`, W / 2, 182);
      divider(x, 222, 300);
      return 268;
    };
    for (const ln of lines) {
      if (y + LH > BOTTOM) y = await cont('המשך');
      if (ln) {
        x.font = `400 ${size}px ${SERIF}`;
        x.fillStyle = INK;
        x.textAlign = align;
        x.fillText(ln, align === 'center' ? W / 2 : W - M - 5, y + Math.round(size * 1.24));
        y += LH;
      } else y += Math.round(LH * 0.55);
    }
    if (o.imgs && o.imgs.length) {
      let top = y + (lines.length ? 46 : 16), avail = BOTTOM - top;
      if (avail < 400) { y = await cont('תמונות'); top = y + 14; avail = BOTTOM - top; }
      photos(x, o.imgs, top, avail);
    }
    await emit(c, x);
  }

  function writePdf(pages, title) {
    const enc = new TextEncoder(), chunks = [], offs = [];
    let len = 0;
    const push = v => { const b = typeof v === 'string' ? enc.encode(v) : v; chunks.push(b); len += b.length; };
    const obj = (n, body) => { offs[n] = len; push(`${n} 0 obj\n`); body(); push('\nendobj\n'); };
    const hex = s => { let h = 'FEFF'; for (let i = 0; i < s.length; i++) h += s.charCodeAt(i).toString(16).padStart(4, '0').toUpperCase(); return `<${h}>`; };
    push(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));
    const n = pages.length, PW = 595.28, PH = 841.89;
    obj(1, () => push('<< /Type /Catalog /Pages 2 0 R >>'));
    obj(2, () => push(`<< /Type /Pages /Count ${n} /Kids [${pages.map((_, i) => `${4 + 3 * i} 0 R`).join(' ')}] >>`));
    obj(3, () => push(`<< /Title ${hex(title)} /Creator (team-b-farewell) >>`));
    pages.forEach((p, i) => {
      const pn = 4 + 3 * i, cn = pn + 1, im = pn + 2;
      const cs = `q ${PW} 0 0 ${PH} 0 0 cm /I${i} Do Q`;
      obj(pn, () => push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /XObject << /I${i} ${im} 0 R >> >> /Contents ${cn} 0 R >>`));
      obj(cn, () => { push(`<< /Length ${cs.length} >>\nstream\n`); push(cs); push('\nendstream'); });
      obj(im, () => {
        push(`<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.bytes.length} >>\nstream\n`);
        push(p.bytes);
        push('\nendstream');
      });
    });
    const size = 4 + 3 * n, xref = len;
    push(`xref\n0 ${size}\n0000000000 65535 f \n`);
    for (let k = 1; k < size; k++) push(String(offs[k]).padStart(10, '0') + ' 00000 n \n');
    push(`trailer\n<< /Size ${size} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    return new Blob(chunks, { type: 'application/pdf' });
  }

  async function build({ title, name, cards, letter, image, team, range, quote, progress = () => {} }) {
    await fontsReady();
    const meta = { title, name, foot: (team && team.name) || title };   // the team at the foot of every page
    const pages = [];
    let num = 0;
    const emit = async (c, x, bare) => {
      num++;
      if (num > 1 && !bare) footer(x, meta, num);
      pages.push(await toJpeg(c));
    };
    progress('מכין את השער…');
    const dates = cards.map(c => c.at).filter(Boolean).sort((a, b) => a - b);
    let cover = null;
    {
      const [c, x] = canvas();
      const emblem = async src => { try { return await bitmap(await (await fetch(src)).blob()); } catch (e) { return null; } };
      cover = {
        title, name, emblems: [await emblem('icons/emblem-iaf.png'), await emblem('icons/emblem-course.png')], bird: await emblem('icons/pin-bird.png'),
        team: team && team.name, quote, range: range || (dates.length ? (dates.length > 1 && dateHe(dates[0]) !== dateHe(dates[dates.length - 1]) ? `${dateHe(dates[0])} – ${dateHe(dates[dates.length - 1])}` : dateHe(dates[0])) : '')
      };
      coverPage(x, cover);
      await emit(c, x);
    }
    // A team photo, if one was put in the site for this team (team/photos.json).
    if (team && team.id) {
      let img = null;
      try {
        // team/photos.json: the team's name, without the word "צוות" and marks ("צוות א׳" → "א"), to its photo
        const map = await (await fetch('team/photos.json', { cache: 'no-cache' })).json();
        const key = String(team.name || '').replace(/צוות/g, '').replace(/[^\p{L}\p{N}]/gu, '');
        const file = map[key] || map[team.id];
        const r = file ? await fetch('team/' + encodeURIComponent(file), { cache: 'no-cache' }) : { ok: false };
        if (r.ok && !/text\/html/.test(r.headers.get('content-type') || '')) img = await bitmap(await r.blob());
      } catch (e) { /* no photo: no page */ }
      if (img) {
        const [c, x] = canvas();
        teamPage(x, img, team.name || '', title);
        if (img.close) img.close();
        await emit(c, x, true);
      }
    }
    for (let i = 0; i < cards.length; i++) {
      const cd = cards[i];
      progress(`קלף ${i + 1} מתוך ${cards.length}`);
      const imgs = [];
      for (const id of (cd.photos || []).slice(0, 3)) {
        try { imgs.push(await bitmap(await image(id))); } catch (e) { /* a missing photo is left out */ }
      }
      await cardPages({
        label: 'מאת',
        title: cd.from,
        note: [cd.staff ? 'סגל' : '', cd.at ? 'נפתח ב־' + dateHe(cd.at) : ''].filter(Boolean).join(' · '),
        text: cd.text,
        imgs
      }, meta, emit);
      imgs.forEach(b => { if (b && b.close) b.close(); });
    }
    if (letter) {
      progress('המכתב לעצמך…');
      await cardPages({ label: 'מכתב', title: 'ממני, אליי', note: letter.at ? 'נפתח ב־' + dateHe(letter.at) : '', text: letter.text, imgs: [] }, meta, emit);
    }
    // the closing page: the cover again, without the poem
    {
      const [c, x] = canvas();
      coverPage(x, Object.assign({}, cover, { quote: null }));
      await emit(c, x, true);
    }
    progress('מרכיב את הקובץ…');
    return writePdf(pages, `${title} - ${name}`);
  }

  return { build, writePdf };
})();
