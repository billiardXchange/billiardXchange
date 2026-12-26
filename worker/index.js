import { sendMail } from './mail.js';
// Facebook, iMessage, and similar apps do not run the website's code when someone shares a link.
// This adds the photo, title, and price of a listing to the page before it is sent, so shared links show them.
// It reads the database as a visitor would, so only live listings are ever shown.
const DB = 'https://xsjjjchkkukujfldaqzs.supabase.co', KEY = 'sb_publishable_lJgxNXA6aRVXPag_H-Df9g_ErqoTveD', SITE = 'https://billiardxchange.com';
const usd = c => '$' + (c / 100).toLocaleString('en-US', { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 });
const read = async (env, q) => {
  const r = await fetch(`${env.DB_URL || DB}/rest/v1/${q}`, { headers: { apikey: KEY }, signal: AbortSignal.timeout(2500) });
  return r.ok ? (await r.json())[0] : null;
};

async function preview(path, env) {
  let m = path.match(/^\/listing\/(\d{1,15})\/?$/);
  if (m) {
    const l = await read(env, `listings?id=eq.${m[1]}&status=eq.live&select=id,title,price_cents,condition,delivery,pickup_area,listing_media(kind,slot,path)`);
    if (!l) return null;
    const p = l.listing_media.filter(x => x.kind === 'photo').sort((a, b) => a.slot.localeCompare(b.slot))[0];
    const how = l.delivery === 'pickup' ? ` Local pickup in ${l.pickup_area}.` : l.delivery === 'both' ? ` Ships, or local pickup in ${l.pickup_area}.` : '';
    return { title: `${l.title}, ${usd(l.price_cents)}`, text: `Condition: ${l.condition}.${how} Approved by a person, with a photo of every listed flaw.`, url: `${SITE}/listing/${l.id}`, image: p && `${DB}/storage/v1/object/public/listing-media/${p.path}` };
  }
  m = path.match(/^\/seller\/([a-z0-9_]{3,24})\/?$/);
  if (m) {
    const s = await read(env, `profiles?handle=eq.${m[1]}&select=handle,display_name`);
    return s && { title: `${s.display_name} on billiardXchange`, text: 'See the pool gear this seller has for sale.', url: `${SITE}/seller/${s.handle}` };
  }
  return null;
}

export default {
  async scheduled(event, env) { await sendMail(env); },
  async fetch(req, env) {
    const page = await env.ASSETS.fetch(req);
    if (!/text\/html/.test(page.headers.get('content-type') || '')) return page;
    let v = null; try { v = await preview(new URL(req.url).pathname, env); } catch { /* the page still works without a preview */ }
    if (!v) return page;
    const set = x => ({ element(e) { e.setAttribute('content', x); } }), drop = { element(e) { e.remove(); } };
    const r = new HTMLRewriter().on('title', { element(e) { e.setInnerContent(v.title); } })
      .on('meta[name=description]', set(v.text)).on('meta[property="og:description"]', set(v.text)).on('meta[property="og:title"]', set(v.title)).on('meta[property="og:url"]', set(v.url));
    if (v.image) r.on('meta[property="og:image"]', set(v.image)).on('meta[property="og:image:width"]', drop).on('meta[property="og:image:height"]', drop);
    // The page now differs from the saved file, so the browser must not reuse the file's version tag.
    const out = r.transform(page), h = new Headers(out.headers); h.delete('etag'); h.set('cache-control', 'no-cache');
    return new Response(out.body, { status: out.status, headers: h });
  }
};
