// צוות ב׳ נפרדים: service worker for notifications only (no offline cache).
// The server sends an empty push; we ask it what to show, using the link this phone saved.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

async function meta() {
  try { const r = await (await caches.open('tbf-meta')).match('meta'); return r ? await r.json() : null; }
  catch (e) { return null; }
}

self.addEventListener('push', e => e.waitUntil((async () => {
  const m = await meta();
  let n = { title: 'צוות ב׳ נפרדים', body: 'יש משהו חדש בשבילך.' };
  if (m && m.api && m.t) {
    try {
      const ac = new AbortController(), to = setTimeout(() => ac.abort(), 15000);
      const r = await fetch(m.api, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ a: 'note', t: m.t }), signal: ac.signal, redirect: 'follow', cache: 'no-store' });
      clearTimeout(to);
      const j = await r.json();
      if (j && j.ok && j.note && j.note.title) n = j.note;
    } catch (err) { /* show the general message */ }
  }
  await self.registration.showNotification(n.title, {
    body: n.body, tag: 'tbf', renotify: true, dir: 'rtl', lang: 'he',
    icon: 'icons/icon-180.png', badge: 'icons/icon-64.png',
    data: { url: (m && m.url) || './' }
  });
})()));

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || './';
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) {
      if ('focus' in c) { await c.focus(); try { await c.navigate(url); } catch (err) { /* same page */ } return; }
    }
    await self.clients.openWindow(url);
  })());
});
