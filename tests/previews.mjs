// Checks the previews that shared links show. Needs a build in dist, and wrangler (fetched by npx).
import { createRequire } from 'node:module'; import http from 'node:http'; import { spawn } from 'node:child_process';
const { chromium } = createRequire(import.meta.url)('playwright'); let mode = 'ok'; const seen = [];
const db = http.createServer((q, s) => { seen.push(q.url); if (mode === 'down') { s.statusCode = 503; return s.end('{}'); } if (mode === 'slow') return;
  s.setHeader('content-type', 'application/json'); s.end(JSON.stringify([{ id: 7, title: '"><script>alert(1)</script> & $1', price_cents: 123450, condition: 'Good', delivery: 'both', pickup_area: 'Austin, TX', listing_media: [{ kind: 'flaw', slot: 'other', path: 'no' }, { kind: 'photo', slot: 'p1', path: 'b' }, { kind: 'photo', slot: 'p0', path: 'a/1.jpg' }] }])); }).listen(54992, '127.0.0.1');
const w = spawn('npx', ['-y', 'wrangler', 'dev', '--port', '54991', '--ip', '127.0.0.1', '--var', 'DB_URL:http://127.0.0.1:54992'], { stdio: 'ignore', detached: true }), get = async p => { const r = await fetch('http://127.0.0.1:54991' + p); return [r, await r.text()]; };
let fail = 0; const ok = (n, c) => { console.log(c ? 'ok  ' : 'FAIL', n); if (!c) fail = 1; };
try {
  for (let i = 0; i < 80; i++) { try { await get('/'); break; } catch { await new Promise(r => setTimeout(r, 500)); } }
  let [r, t] = await get('/listing/7');
  ok('only live listings are asked for', seen[0].includes('id=eq.7&status=eq.live')); ok('title and price', t.includes('&lt;script&gt;alert(1)&lt;/script&gt; &amp; $1, $1,234.50</title>'));
  // Inside a quoted value, <script> is only text. What matters is that a title cannot close the quote, so read it the way a browser does.
  const b = await chromium.launch(), g = await b.newPage(); await g.route('**/*', x => x.abort()); let ran = 0; g.on('dialog', d => { ran++; d.dismiss(); }); await g.setContent(t);
  ok('titles cannot add code', !ran && await g.evaluate(() => ![...document.scripts].some(s => /alert/.test(s.textContent)) && document.querySelector('meta[property="og:title"]').content === '"><script>alert(1)</script> & $1, $1,234.50')); await b.close(); ok('first photo', t.includes('/listing-media/a/1.jpg"')); ok('pickup', t.includes('local pickup in Austin, TX')); ok('security headers stay', /default-src/.test(r.headers.get('content-security-policy')));
  const n = seen.length; await get('/'); await get('/listing/abc'); ok('other pages skip the lookup', seen.length === n);
  for (mode of ['down', 'slow']) { [r, t] = await get('/listing/7'); ok(`the page still loads when the database is ${mode}`, r.status === 200 && t.includes('id="main"') && t.includes('share.png')); }
} finally { process.kill(-w.pid); db.closeAllConnections(); db.close(); }
process.exit(fail);
