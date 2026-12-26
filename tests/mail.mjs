// Checks the emails the server sends, with stand-ins for the database and Resend.
import http from 'node:http'; import { sendMail, write } from '../worker/mail.js';
let fail = 0; const ok = (n, c) => { console.log(c ? 'ok  ' : 'FAIL', n); if (!c) fail = 1; };
let queue = [], done, sent = [], answer = () => 200, asked = 0;
const srv = http.createServer(async (q, s) => { let b = ''; for await (const c of q) b += c; b = JSON.parse(b); s.setHeader('content-type', 'application/json');
  if (q.url.endsWith('mail_next')) { asked++; ok('uses the secret key', q.headers.apikey === 'sk' && !q.headers.authorization); return s.end(JSON.stringify(queue)); }
  if (q.url.endsWith('mail_done')) { done = b.results; s.statusCode = 204; return s.end(); }
  s.statusCode = answer(b); if (s.statusCode === 200) sent.push({ ...b, key: q.headers['idempotency-key'] }); s.end('{}'); });
await new Promise(r => srv.listen(0, '127.0.0.1', r)); const U = `http://127.0.0.1:${srv.address().port}`, env = { DB_URL: U, MAIL_URL: U, SUPABASE_SECRET_KEY: 'sk', RESEND_API_KEY: 'rk' };
const m = (id, kind, data = {}) => ({ id, kind, listing_id: 7, email: `p${id}@example.com`, data: { title: 'Runde "<b>"\nBcc: x', seller: 'Mike R.', category: 'Cues', price_cents: 260000, note: '<script>1</script>', ...data } });
await sendMail({ ...env, RESEND_API_KEY: '' }); ok('does nothing until both secrets are set', asked === 0);
queue = [m(1, 'review'), m(2, 'live'), m(3, 'fixes'), m(4, 'removed'), m(5, 'mystery'), m(6, 'apply', { shop: 'A <script>', about: 'x' }), m(7, 'vendor_yes', { shop: 'A' }), m(8, 'vendor_no', { shop: 'A' })]; await sendMail(env);
ok('sends each kind to the right person', sent.map(x => x.to[0]).join() === 'p1@example.com,p2@example.com,p3@example.com,p4@example.com,p6@example.com,p7@example.com,p8@example.com'); ok('marks them sent', done.map(x => x.ok).join() === 'true,true,true,true,false,true,true,true' && done[4].stop);
ok('each has its own key', new Set(sent.map(x => x.key)).size === 7); ok('titles and notes cannot add code', sent.every(x => !/<script>|Runde "<b>/.test(x.html))); ok('subjects stay on one line', sent.every(x => !/[\r\n]/.test(x.subject)));
ok('links are right', sent[0].html.includes('/review"') && sent[1].html.includes('/listing/7"') && sent[2].html.includes('/sell/7"')); ok('price shows', sent[0].text.includes('$2,600'));
sent = []; answer = b => b.to[0].startsWith('p2') ? 429 : 200; queue = [m(1, 'live'), m(2, 'live'), m(3, 'live')]; await sendMail(env); ok('over the daily limit, the rest wait', sent.length === 1 && done.length === 2 && !done[1].ok && !done[1].stop);
answer = () => 422; queue = [m(1, 'live')]; await sendMail(env); ok('a bad address is not tried forever', done[0].stop); answer = () => 500; await sendMail(env); ok('a Resend outage is tried again', !done[0].ok && !done[0].stop);
srv.close(); if (process.argv[2]) (await import('node:fs')).writeFileSync(process.argv[2], write({ kind: 'fixes', listing_id: 7, data: { title: '2003 Runde Custom', note: 'Please add a closer photo of the ding near the joint.' } }).html); process.exit(fail);
