// Local test server: the site plus the Apps Script server running on stand-in services.
// node dev/server.js [port]   →   http://localhost:8787/?u=…   and   http://localhost:8787/#admin
// GET /__time?at=<ms>|&add=<ms>|&real=1 moves the server's clock; /__reset starts over; /__data dumps the data;
// /__noapi?on=1 serves an empty config.js (to try the setup screen on #admin).
const http = require('http');
const fs = require('fs');
const path = require('path');
const { loadServer } = require('./gas-mock');

const ROOT = path.join(__dirname, '..');
const PORT = +process.argv[2] || 8787;
const LAG = +(process.env.LAG || 150);
let S = loadServer({ code: process.env.SERVER_CODE || undefined });
let clock = null;
let noApi = false;

const TYPES = { '.gs': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.json': 'application/json', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };

function send(res, code, body, type) {
  res.writeHead(code, { 'Content-Type': type || 'application/json', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' });
  res.end(body);
}

http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (req.method === 'POST' && u.pathname === '/api') {
    let body = '';
    req.on('data', c => { body += c; });
    req.on('end', () => setTimeout(() => {
      try { send(res, 200, S.ctx.doPost({ postData: { contents: body } }).getContent()); }
      catch (e) { send(res, 500, JSON.stringify({ ok: false, error: 'crash', message: String(e) })); }
    }, LAG));
    return;
  }
  if (req.method === 'GET' && u.pathname === '/api') return send(res, 200, S.ctx.doGet().getContent());
  if (u.pathname === '/__noapi') { noApi = u.searchParams.get('on') === '1'; return send(res, 200, JSON.stringify({ noApi })); }
  if (u.pathname === '/__time') {
    if (u.searchParams.has('real')) clock = null;
    if (u.searchParams.has('at')) clock = +u.searchParams.get('at');
    if (u.searchParams.has('add')) clock = (clock == null ? Date.now() : clock) + +u.searchParams.get('add');
    S.setNow(clock);
    return send(res, 200, JSON.stringify({ now: S.now() }));
  }
  if (u.pathname === '/__reset') { S = loadServer({ code: process.env.SERVER_CODE || undefined }); clock = null; return send(res, 200, '{"ok":true}'); }
  if (u.pathname === '/__data') return send(res, 200, JSON.stringify(S.data()));
  if (u.pathname === '/config.js') return send(res, 200, noApi ? "window.TBF_API = '';" : "window.TBF_API = '/api';", TYPES['.js']);
  let p = decodeURIComponent(u.pathname);
  if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, path.normalize(p).replace(/^(\.\.[/\\])+/, ''));
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return send(res, 404, 'not found', 'text/plain');
  send(res, 200, fs.readFileSync(f), TYPES[path.extname(f)] || 'application/octet-stream');
}).listen(PORT, () => console.log('http://localhost:' + PORT));
