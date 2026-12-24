import { createClient } from '@supabase/supabase-js';
import { esc, hasQ } from './rules.js';

// The publishable key is meant to be public. The database rules decide what each person can do.
const URL_ = import.meta.env.VITE_SUPABASE_URL || 'https://xsjjjchkkukujfldaqzs.supabase.co';
const KEY = import.meta.env.VITE_SUPABASE_KEY || 'sb_publishable_lJgxNXA6aRVXPag_H-Df9g_ErqoTveD';
// The first test address now sends people to the real one, keeping the page they asked for.
if (location.hostname === 'billiardxchange.kruiz4268.workers.dev') location.replace('https://billiardxchange.com' + location.pathname + location.search + location.hash);
export const db = createClient(URL_, KEY);

export const $ = s => document.querySelector(s);
export const usd = n => '$' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
export const opts = (a, v) => a.map(([k, t]) => `<option value="${esc(k)}"${String(k) === String(v ?? '') ? ' selected' : ''}>${esc(t)}</option>`).join('');
let timer;
export const toast = m => { $('#toast').textContent = m; clearTimeout(timer); timer = setTimeout(() => $('#toast').textContent = '', 5000); };
// Throws on any database error, so nothing fails silently.
export const run = async q => { const { data, error } = await q; if (error) throw error; return data; };
export const friendly = e => /Failed to fetch|NetworkError|Load failed/i.test(e.message) ? 'Could not reach the server. Check your connection and try again.' : e.message;

export const LISTING = '*, listing_media(*), listing_fees(fee_cents), seller:profiles!listings_seller_id_fkey(id, handle, display_name, location)';
export const fileUrl = path => db.storage.from('listing-media').getPublicUrl(path).data.publicUrl;
// Database row -> the short names the shared rules use.
export const shape = r => {
  const m = { photo: {}, flaw: {}, video: {}, roll: {} };
  for (const x of r.listing_media || []) m[x.kind][x.slot] = { ...x, url: fileUrl(x.path) };
  return { row: r, id: r.id, c: r.category, t: r.title, maker: r.maker, d: r.description, f: r.flaws, cond: r.condition, p: (r.price_cents || 0) / 100, status: r.status, deliv: r.delivery, area: r.pickup_area,
    // special amounts set by an admin, or null for the normal ones
    feeSet: r.listing_fees ? r.listing_fees.fee_cents / 100 : null, shipSet: r.ship_set_cents != null ? r.ship_set_cents / 100 : null,
    q: hasQ(r.category) ? r.details : undefined, extra: hasQ(r.category) ? {} : r.details, m, seller: r.seller };
};
