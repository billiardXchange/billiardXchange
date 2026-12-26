// A small local stand-in for Supabase sign-in and file storage. Data requests go to PostgREST with the real database rules.
import http from 'node:http'; import { createHmac, randomUUID } from 'node:crypto'; import { execFileSync } from 'node:child_process';
const { SECRET, PGDIR, REST } = process.env, users = new Map(), files = new Map();
const b64 = x => Buffer.from(x).toString('base64url');
const sign = sub => { const h = b64('{"alg":"HS256","typ":"JWT"}') + '.' + b64(JSON.stringify({ sub, role: 'authenticated', aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })); return h + '.' + createHmac('sha256', SECRET).update(h).digest('base64url'); };
const claims = r => { try { return JSON.parse(Buffer.from(r.headers.authorization.split('.')[1], 'base64url')); } catch { return null; } };
const sql = q => execFileSync('psql', ['-h', PGDIR, '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-qAt', '-c', q], { stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
const as = (uid, q) => sql(`begin; set local role authenticated; set local test.uid='${uid}'; ${q}; commit;`), lit = s => `'${s.replaceAll("'", "''")}'`;
const pub = u => ({ id: u.id, email: u.email, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' });
const session = u => ({ access_token: sign(u.id), token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'r', user: pub(u) });
http.createServer(async (q, r) => {
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*, authorization, apikey, content-type, x-client-info, prefer, accept-profile, content-profile, x-upsert, cache-control, x-supabase-api-version, range, range-unit', 'access-control-allow-methods': '*', 'access-control-expose-headers': 'content-range' };
  const send = (c, b, h = {}) => { r.writeHead(c, { ...cors, 'content-type': 'application/json', ...h }); r.end(Buffer.isBuffer(b) ? b : JSON.stringify(b)); };
  if (q.method === 'OPTIONS') return send(200, {});
  const body = await new Promise(ok => { const a = []; q.on('data', d => a.push(d)).on('end', () => ok(Buffer.concat(a))); }), u = new URL(q.url, 'http://x'), p = u.pathname;
  try {
    if (p === '/auth/v1/signup') { const { email, password } = JSON.parse(body), n = { id: randomUUID(), email, password }; sql(`insert into auth.users values ('${n.id}', ${lit(email)})${email.startsWith('staff') ? `; insert into staff values ('${n.id}', ${email.includes('admin')})` : ''}`); users.set(email, n); return send(200, email.startsWith('new') ? pub(n) : session(n)); }
    if (p === '/auth/v1/token') { const { email, password } = JSON.parse(body), n = users.get(email); return n?.password === password ? send(200, session(n)) : send(400, { code: 'invalid_credentials', msg: 'Invalid login credentials' }); }
    if (p === '/auth/v1/logout') return send(204, {});
    if (p.startsWith('/auth/v1/user')) return send(200, pub([...users.values()].find(x => x.id === claims(q)?.sub)));
    const o = '/storage/v1/object/';
    if (p.startsWith(o + 'public/')) { const f = files.get(decodeURIComponent(p.split('/listing-media/')[1])); if (!f) return send(404, {}); const m = /bytes=(\d+)-(\d*)/.exec(q.headers.range || ''), a = m ? +m[1] : 0, z = m && m[2] ? +m[2] : f.b.length - 1; return send(m ? 206 : 200, f.b.subarray(a, z + 1), { 'content-type': f.t, 'accept-ranges': 'bytes', ...(m ? { 'content-range': `bytes ${a}-${z}/${f.b.length}` } : {}) }); }
    if (p.startsWith(o) && q.method === 'POST') { const k = decodeURIComponent(p.split('/listing-media/')[1]), fd = await new Response(body, { headers: { 'content-type': q.headers['content-type'] } }).formData(), f = [...fd.values()].find(x => typeof x !== 'string'); as(claims(q).sub, `insert into storage.objects (bucket_id,name) values ('listing-media',${lit(k)})`); files.set(k, { b: Buffer.from(await f.arrayBuffer()), t: f.type }); return send(200, { Key: k, Id: '1' }); }
    if (p.startsWith(o) && q.method === 'DELETE') { for (const k of JSON.parse(body).prefixes) if (as(claims(q).sub, `delete from storage.objects where name=${lit(k)} returning 1`)) files.delete(k); return send(200, []); }
    if (p === '/files') return send(200, [...files.keys()]);
    if (p.startsWith('/rest/v1/')) {
      const h = { ...q.headers }; delete h.host; delete h['content-length']; delete h.connection; if (!claims(q)) delete h.authorization;
      const x = await fetch(REST + p.slice(8) + u.search, { method: q.method, headers: h, body: ['GET', 'HEAD'].includes(q.method) ? undefined : body });
      r.writeHead(x.status, { ...cors, 'content-type': x.headers.get('content-type') || 'application/json', ...(x.headers.get('content-range') ? { 'content-range': x.headers.get('content-range') } : {}) }); return r.end(Buffer.from(await x.arrayBuffer()));
    }
    send(404, {});
  } catch (e) { send(403, { statusCode: '403', error: 'Unauthorized', message: String(e.stderr || e.message) }); }
}).listen(54999, '127.0.0.1');
