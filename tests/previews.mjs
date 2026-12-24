// Checks the previews that shared links show. Needs a build in dist, and wrangler (fetched by npx).
import http from 'node:http'; import { spawn } from 'node:child_process';
let mode = 'ok'; const seen = [];
const db = http.createServer((q, s) => { seen.push(q.url); if (mode === 'down') { s.statusCode = 503; return s.end('{}'); } if (mode === 'slow') return;
  s.setHeader('content-type', 'application/json'); s.end(JSON.stringify([{ id: 7, title: '"><script>alert(1)</script> & $1', price_cents: 123450, condition: 'Good', delivery: 'both', pickup_area: 'Austin, TX', listing_media: [{ kind: 'flaw', slot: 'other', path: 'no' }, { kind: 'photo', slot: 'p1', path: 'b' }, { kind: 'photo', slot: 'p0', path: 'a/1.jpg' }] }])); }).listen(54992, '127.0.0.1');
const w = spawn('npx', ['-y', 'wrangler', 'dev', '--port', '54991', '--ip', '127.0.0.1', '--var', 'DB_URL:http://127.0.0.1:54992'], { stdio: 'ignore', detached: true }), get = async p => { const r = await fetch('http://127.0.0.1:54991' + p); return [r, await r.text()]; };
let fail = 0; const ok = (n, c) => { console.log(c ? 'ok  ' : 'FAIL', n); if (!c) fail = 1; };
try {
  for (let i = 0; i < 80; i++) { try { await get('/'); break; } catch { await new Promise(r => setTimeout(r, 500)); } }
  let [r, t] = await get('/listing/7');
  ok('only live listings are asked for', seen[0].includes('id=eq.7&status=eq.live')); ok('title and price', t.includes('&lt;script&gt;alert(1)&lt;/script&gt; &amp; $1, $1,234.50</title>'));
  ok('titles cannot add code', !t.includes('<script>alert')); ok('first photo', t.includes('/listing-media/a/1.jpg"')); ok('pickup', t.includes('local pickup in Austin, TX')); ok('security headers stay', /default-src/.test(r.headers.get('content-security-policy')));
  const n = seen.length; await get('/'); await get('/listing/abc'); ok('other pages skip the lookup', seen.length === n);
  for (mode of ['down', 'slow']) { [r, t] = await get('/listing/7'); ok(`the page still loads when the database is ${mode}`, r.status === 200 && t.includes('id="main"') && t.includes('share.png')); }
} finally { process.kill(-w.pid); db.closeAllConnections(); db.close(); }
process.exit(fail);
