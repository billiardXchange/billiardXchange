// Sends the emails that the database has waiting. Runs every minute.
// Needs two secrets in Cloudflare: SUPABASE_SECRET_KEY and RESEND_API_KEY. Until both are there, it does nothing.
const DB = 'https://xsjjjchkkukujfldaqzs.supabase.co', SITE = 'https://billiardxchange.com', FROM = 'billiardXchange <support@billiardxchange.com>';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const usd = c => '$' + ((c || 0) / 100).toLocaleString('en-US', { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 });
const line = s => String(s ?? '').replace(/\s+/g, ' ').trim(); // a subject has to stay on one line

// Each email: subject, paragraphs, and one button.
const MAIL = {
  review: (d, id) => ({ s: `New listing to review: ${line(d.title)}`, p: [`${d.seller} sent in a listing.`, `${d.title}. ${d.category}, ${usd(d.price_cents)}.`], b: ['Open the review desk', `${SITE}/review`] }),
  live: (d, id) => ({ s: `Your listing is live: ${line(d.title)}`, p: ['Good news. We approved your listing, and buyers can see it now.', `${d.title}`, 'Share the link with friends or in your Facebook groups. Your photo and price show up in the post.'], b: ['See your listing', `${SITE}/listing/${id}`] }),
  fixes: (d, id) => ({ s: `Your listing needs a change: ${line(d.title)}`, p: [`We looked at your listing, ${d.title}, and need you to change something before it can go live.`, `What to change: ${d.note}`, 'Make the change, then tap Send for review.'], b: ['Fix my listing', `${SITE}/sell/${id}`] }),
  apply: d => ({ s: `Vendor application: ${line(d.shop)}`, p: [`${d.shop} wants to sell on billiardXchange.`, `${d.about}`], b: ['Open the review desk', `${SITE}/review`] }),
  vendor_yes: d => ({ s: 'You are approved to sell on billiardXchange', p: [`Welcome aboard. ${d.shop} is now on our Meet our vendors page.`, 'You can start listing now. We check each listing before it goes live.'], b: ['List an item', `${SITE}/sell`] }),
  vendor_no: d => ({ s: 'Your vendor application', p: [`Thank you for applying with ${d.shop}. We are not able to approve it right now.`, 'If you have a question, reply to this email. You can apply again later.'], b: ['Go to billiardXchange', `${SITE}/`] }),
  removed: (d, id) => ({ s: `We took down your listing: ${line(d.title)}`, p: [`We took your listing, ${d.title}, off the site.`, 'If you have a question about this, reply to this email.'], b: ['Go to my locker', `${SITE}/account`] })
};
export const write = m => {
  const x = MAIL[m.kind]?.(m.data, m.listing_id); if (!x) return null;
  const foot = 'You are getting this because you have an account at billiardxchange.com. Questions? Reply to this email.';
  return { subject: x.s.slice(0, 150), text: [...x.p, `${x.b[0]}: ${x.b[1]}`, foot].join('\n\n'),
    html: `<!doctype html><html lang="en"><body style="margin:0;background:#f4f4f2;padding:24px 12px;font-family:Arial,sans-serif;color:#0a0a0b"><div style="max-width:520px;margin:0 auto;background:#fff;border-radius:6px;overflow:hidden"><div style="background:#0a0a0b;color:#fff;padding:18px 24px;font-size:20px;font-weight:bold">billiard<span style="color:#4a62ff">X</span>change</div><div style="padding:24px">${x.p.map(t => `<p style="font-size:17px;line-height:1.5;margin:0 0 16px;white-space:pre-line">${esc(t)}</p>`).join('')}<p style="margin:24px 0 8px"><a href="${esc(x.b[1])}" style="background:#001eff;color:#fff;text-decoration:none;font-weight:bold;font-size:17px;padding:14px 22px;border-radius:4px;display:inline-block">${esc(x.b[0])}</a></p></div><p style="font-size:13px;line-height:1.5;color:#5d5e66;margin:0;padding:0 24px 24px">${esc(foot)}</p></div></body></html>` };
};

export async function sendMail(env) {
  if (!env.SUPABASE_SECRET_KEY || !env.RESEND_API_KEY) return 0;
  const rpc = async (name, body) => {
    const r = await fetch(`${env.DB_URL || DB}/rest/v1/rpc/${name}`, { method: 'POST', headers: { apikey: env.SUPABASE_SECRET_KEY, 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(10000) });
    if (!r.ok) throw new Error(`${name}: ${r.status} ${(await r.text()).slice(0, 200)}`); return r.status === 204 ? null : r.json();
  };
  const mail = await rpc('mail_next', { how_many: 10 }), done = [];
  for (const m of mail) {
    const x = write(m); if (!x) { done.push({ id: m.id, ok: false, stop: true, problem: 'Unknown email: ' + m.kind }); continue; }
    try {
      // The key stops Resend from sending the same email twice if we have to ask again.
      const r = await fetch(`${env.MAIL_URL || 'https://api.resend.com'}/emails`, { method: 'POST', headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json', 'idempotency-key': `outbox-${m.id}` }, body: JSON.stringify({ from: FROM, to: [m.email], ...x }), signal: AbortSignal.timeout(10000) });
      const why = r.ok ? '' : `${r.status} ${(await r.text()).slice(0, 200)}`;
      done.push({ id: m.id, ok: r.ok, stop: r.status === 422, problem: why });
      if (r.status === 429 || r.status === 401 || r.status === 403) { console.error('Resend refused:', why); break; } // the rest wait for their next try
    } catch (e) { done.push({ id: m.id, ok: false, stop: false, problem: String(e.message) }); }
    await new Promise(ok => setTimeout(ok, 300));
  }
  if (done.length) await rpc('mail_done', { results: done });
  return done.filter(x => x.ok).length;
}
