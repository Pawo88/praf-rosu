/* Praf Roșu: server pentru site și coop. Node 18+, fără nicio dependență.
   Serverul ține camerele și transmite mesajele; lumea e calculată pe telefonul unuia dintre jucători (gazda).
   Dacă gazda iese, serverul numește alt jucător. Nimic nu se salvează pe disc. */
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const PORT = process.env.PORT || 3000, PUB = path.join(__dirname, 'public');
const MAXP = 3, MAXROOMS = 500, BODY = 64 * 1024, HOST_SILENCE = 6000, DROP = 10 * 60e3, EMPTY = 30 * 60e3;
const rooms = new Map(), hits = new Map();
const TYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.mp4': 'video/mp4', '.mp3': 'audio/mpeg', '.webmanifest': 'application/manifest+json' };

const id = n => crypto.randomBytes(n).toString('hex');
const code = () => { const a = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; let c; do c = Array.from(crypto.randomBytes(5), b => a[b % a.length]).join(''); while (rooms.has(c)); return c; };
const send = (res, st, o) => { const b = JSON.stringify(o); res.writeHead(st, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(b); };
const clean = s => String(s || '').replace(/[<>&"'`\u0000-\u001f]/g, '').trim().slice(0, 14) || 'Jucător';

function push(m, o, volatile) {
  if (m.res && !m.res.destroyed) { if (volatile && m.res.writableLength > 256 * 1024) return; m.res.write('data: ' + JSON.stringify(o) + '\n\n'); }
  else if (!volatile && m.q.length < 200) m.q.push(o); /* mesajele importante așteaptă reconectarea */
}
const state = r => ({ sys: 1, code: r.code, host: r.host, pl: r.m.map(m => ({ id: m.id, name: m.name, fac: m.fac, slot: m.slot, on: !!m.res })) });
const tell = r => { const s = state(r); for (const m of r.m) if (m.res) push(m, s, true); };
function elect(r, avoid) {
  const c = r.m.filter(m => m.res), n = c.find(m => m.id !== avoid && m.synced) || c.find(m => m.id !== avoid) || c[0];
  if (n && n.id !== r.host) { r.host = n.id; n.last = Date.now(); return true; }
}
const limited = (ip, k, max, ms) => { const key = ip + k, n = Date.now(), h = hits.get(key); if (!h || n > h.t) { hits.set(key, { n: 1, t: n + ms }); return false; } return ++h.n > max; };
const auth = u => { const r = rooms.get(u.searchParams.get('c')), m = r && r.m.find(m => m.id === u.searchParams.get('p') && m.key === u.searchParams.get('k')); return m ? [r, m] : []; };
function body(req, res, fn) {
  let b = '', bad = false;
  req.on('data', d => { b += d; if (b.length > BODY && !bad) { bad = true; send(res, 413, { err: 'prea mare' }); req.destroy(); } });
  req.on('end', () => { if (bad) return; let o; try { o = JSON.parse(b || '{}'); } catch { return send(res, 400, { err: 'json' }); } fn(o); });
}

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x'), p = u.pathname, ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress).split(',')[0].trim();
  if (p === '/api/ping') { res.writeHead(200, { 'content-type': 'text/plain', 'cache-control': 'no-store' }); return res.end('praf-rosu'); }

  if (p === '/api/join' && req.method === 'POST') return body(req, res, o => {
    if (limited(ip, 'j', 40, 60e3)) return send(res, 429, { err: 'Prea multe încercări. Așteaptă un minut.' });
    const fac = [0, 1, 2].includes(o.fac) ? o.fac : 0; let r;
    if (o.code) { r = rooms.get(String(o.code).toUpperCase()); if (!r) return send(res, 404, { err: 'Camera nu există sau s-a închis.' }); }
    else { if (rooms.size >= MAXROOMS) return send(res, 503, { err: 'Serverul e plin.' }); r = { code: code(), m: [], host: null, t: Date.now() }; rooms.set(r.code, r); }
    let m = o.key && r.m.find(m => m.key === o.key);
    if (m) { m.fac = fac; m.name = clean(o.name); m.synced = false; if (r.host === m.id) elect(r, m.id); }
    else {
      if (r.m.length >= MAXP) { const off = r.m.find(m => !m.res); if (!off) return send(res, 409, { err: 'Camera e plină.' }); r.m.splice(r.m.indexOf(off), 1); if (r.host === off.id) r.host = null; }
      const slot = [0, 1, 2].find(s => !r.m.some(m => m.slot === s));
      m = { id: id(4), key: id(16), name: clean(o.name), fac, slot, q: [], res: null, last: Date.now(), off: Date.now(), n: 0, nt: 0 };
      r.m.push(m); if (!r.host) r.host = m.id;
    }
    send(res, 200, { code: r.code, id: m.id, key: m.key, host: r.host === m.id }); tell(r);
  });

  if (p === '/api/ev') {
    const [r, m] = auth(u); if (!m) return send(res, 404, { err: 'cameră' });
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache, no-transform', 'x-accel-buffering': 'no', connection: 'keep-alive' });
    if (m.res) m.res.end(); m.res = res; m.last = Date.now(); res.write('retry: 1500\n\n');
    if (!r.m.some(x => x.id === r.host && x.res)) r.host = m.id;
    const q = m.q; m.q = []; tell(r); for (const o of q) push(m, o);
    req.on('close', () => { if (m.res === res) { m.res = null; m.off = Date.now(); if (r.host === m.id) elect(r, m.id); tell(r); } });
    return;
  }

  if (p === '/api/m' && req.method === 'POST') {
    const [r, m] = auth(u); if (!m) return send(res, 404, { err: 'cameră' });
    return body(req, res, o => {
      const n = Date.now(); if (n > m.nt) { m.nt = n + 1000; m.n = 0; } if (++m.n > 30) return send(res, 429, { err: 'ritm' });
      m.last = n; r.t = n;
      for (const x of Array.isArray(o) ? o.slice(0, 60) : []) {
        if (!x || typeof x.d !== 'object' || !x.d) continue; const vol = !!x.d.s;
        if (vol && r.host !== m.id) continue; /* doar gazda trimite starea lumii */
        for (const t of r.m) if (t !== m && (x.to === 'all' || x.to === t.id || x.to === 'host' && t.id === r.host)) { if (vol && t.res) t.synced = true; push(t, { f: m.id, d: x.d }, vol); }
      }
      res.writeHead(204); res.end();
    });
  }

  if (p === '/api/name' && req.method === 'POST') {
    const [r, m] = auth(u); if (!m) return send(res, 404, { err: 'cameră' });
    return body(req, res, o => { if (limited(ip, 'n', 20, 60e3)) return send(res, 429, { err: 'ritm' }); m.name = clean(o.name); send(res, 200, { name: m.name }); tell(r); });
  }

  if (p === '/api/leave' && req.method === 'POST') {
    const [r, m] = auth(u); if (m) { r.m.splice(r.m.indexOf(m), 1); if (m.res) m.res.end(); if (r.host === m.id) { r.host = null; elect(r); } if (r.m.length) tell(r); else rooms.delete(r.code); }
    res.writeHead(204); return res.end();
  }

  /* fișierele jocului */
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
  let f; try { f = path.normalize(path.join(PUB, decodeURIComponent(p === '/' ? '/index.html' : p))); } catch { res.writeHead(400); return res.end(); }
  if (!f.startsWith(PUB + path.sep)) { res.writeHead(403); return res.end(); }
  fs.stat(f, (e, s) => {
    if (e || !s.isFile()) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); return res.end('Nu există'); }
    const tag = `"${s.size.toString(36)}-${Math.floor(s.mtimeMs).toString(36)}"`, h = { 'content-type': TYPE[path.extname(f)] || 'application/octet-stream', etag: tag, 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff' };
    if (req.headers['if-none-match'] === tag) { res.writeHead(304, h); return res.end(); }
    if (h['content-type'] === 'video/mp4') { /* iPhone cere filmele pe bucăți */
      h['accept-ranges'] = 'bytes'; const g = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
      if (g && (g[1] || g[2])) {
        const a = g[1] ? +g[1] : Math.max(0, s.size - +g[2]), b = g[1] && g[2] ? Math.min(+g[2], s.size - 1) : s.size - 1;
        if (a > b || a >= s.size) { res.writeHead(416, { 'content-range': `bytes */${s.size}` }); return res.end(); }
        h['content-range'] = `bytes ${a}-${b}/${s.size}`; h['content-length'] = b - a + 1; res.writeHead(206, h); if (req.method === 'HEAD') return res.end(); return fs.createReadStream(f, { start: a, end: b }).pipe(res);
      }
    }
    h['content-length'] = s.size; res.writeHead(200, h); if (req.method === 'HEAD') return res.end(); fs.createReadStream(f).pipe(res);
  });
});

setInterval(() => {
  const n = Date.now();
  for (const [c, r] of rooms) {
    const h = r.m.find(m => m.id === r.host);
    if ((!h || !h.res || n - h.last > HOST_SILENCE) && elect(r, r.host)) tell(r);
    const k = r.m.length; r.m = r.m.filter(m => m.res || n - m.off < DROP); if (r.m.length !== k) tell(r);
    if (!r.m.some(m => m.res) && n - r.t > EMPTY || !r.m.length && n - r.t > 60e3) rooms.delete(c);
  }
  for (const [k, h] of hits) if (n > h.t) hits.delete(k);
}, 2000).unref();
setInterval(() => { for (const r of rooms.values()) for (const m of r.m) if (m.res) push(m, { sys: 2 }, true); }, 5000).unref();
server.keepAliveTimeout = 65000;
server.listen(PORT, () => console.log('Praf Roșu pornit pe portul ' + PORT));
