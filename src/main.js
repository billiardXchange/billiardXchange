import './style.css'; import './site.css';
import { esc, COND, CATS, flawSlots, rollSlots, odd, nat, ivory, saleFee, STATES } from './rules.js';
import { HERO, ICONS } from './art.js';
import { db, run, $, usd, opts, toast, friendly, shape, fileUrl, LISTING } from './lib.js';
import { addPhoto, dropPhoto } from './media.js';
import { cover, card, details, flaws, videos, photos, condText, shipping, pickup, heart } from './views.js';
import { FILTERED, spec, drawer, change, drop, filterBar } from './filters.js';
import { PRIVACY } from './privacy.js';
import * as sell from './sell.js';

const main = $('#main'), dlg = $('#dlg'), flt = $('#flt');
let user = null, me = null, info = null, vendor = null, staff = false, admin = false, saved = new Set(), turn = 0, filters = { q: '', c: '', cond: '', max: '', get: '', sort: 'new' };
let specs = {}; // picked cue and shaft details
const PAGE = 24, STATUS = { draft: 'Draft', pending: 'In review', fixes: 'Needs changes', live: 'Live', removed: 'Removed', sold: 'Sold' };

const go = path => { history.pushState({}, '', path); route(); scrollTo(0, 0); };
const page = (t, h) => { document.title = t ? `${t} | BilliardXchange` : 'BilliardXchange'; main.innerHTML = `<div class="w sec">${h}</div>`; };
const signIn = () => { sessionStorage.setItem('next', location.pathname); go('/signin'); };

async function whoAmI(session) {
  user = session?.user || null; me = info = vendor = null; staff = admin = false; saved = new Set();
  if (user) [me, info, vendor, staff, admin, saved] = await Promise.all([run(db.from('profiles').select().eq('id', user.id).maybeSingle()), run(db.from('seller_info').select().eq('user_id', user.id).maybeSingle()), run(db.from('vendors').select().eq('user_id', user.id).maybeSingle()), run(db.rpc('is_staff')), run(db.rpc('is_admin')), run(db.from('saves').select('listing_id')).then(a => new Set(a.map(x => x.listing_id)))]);
}
const canSell = () => admin || vendor?.status === 'approved';
function nav() {
  const a = [['/', 'Browse'], ['/vendors', 'Vendors'], ...(canSell() ? [['/sell', 'Sell']] : []), ...(user ? [['/account', 'My locker']] : [['/signin', 'Sign in']]), ...(staff ? [['/review', 'Review']] : [])];
  $('#nav').innerHTML = a.map(([h, t]) => `<a href="${h}" ${location.pathname === h ? 'aria-current="page"' : ''}>${t}</a>`).join('');
}

const query = (from = 0) => {
  const f = filters, s = FILTERED.includes(f.c) ? spec(f.c, specs) : {}, picked = Object.keys(s).length;
  let q = (picked ? db.rpc('find_cues', { f: s }, { count: 'exact' }).select(LISTING) : db.from('listings').select(LISTING, { count: 'exact' })).eq('status', 'live');
  if (f.c) q = q.eq('category', f.c); if (f.cond) q = q.eq('condition', f.cond); if (f.max) q = q.lte('price_cents', f.max * 100); if (f.get) q = q.in('delivery', ['both', 'pickup']);
  if (f.q.trim()) q = q.textSearch('search', f.q.trim(), { type: 'websearch', config: 'english' });
  q = f.sort === 'low' ? q.order('price_cents') : f.sort === 'high' ? q.order('price_cents', { ascending: false }) : q.order('live_at', { ascending: false });
  return q.order('id', { ascending: false }).range(from, from + PAGE - 1);
};
let gridTurn = 0;
async function grid(more) {
  $('#spec').innerHTML = filterBar(filters.c, specs);
  const my = ++gridTurn, g = $('#grid'), { data, error, count } = await query(more ? g.children.length : 0);
  if (my !== gridTurn || !g.isConnected) return; if (error) throw error;
  const h = data.map(r => card(shape(r), saved)).join(''); if (more) g.insertAdjacentHTML('beforeend', h); else g.innerHTML = h;
  if (flt.open) $('#flt-n').textContent = `Show ${count} ${count === 1 ? 'item' : 'items'}`;
  const any = $('#spec .ftag') || filters.q || filters.c || filters.cond || filters.max || filters.get;
  if (!count) g.innerHTML = `<div class="full"><h3>${any ? 'Nothing matches yet' : 'The first listings are on their way'}</h3><p>${any ? 'Try removing a filter or widening a range.' : 'Want to sell here? Apply to be one of our first vendors.'}</p><br>${any ? '<button data-act="clear">Clear filters</button>' : `<a class="btn go" href="${canSell() ? '/sell' : '/apply'}">${canSell() ? 'List an item' : 'Apply to sell'}</a>`}</div>`;
  $('#count').textContent = count ? `${count} ${count === 1 ? 'item' : 'items'}` : ''; $('#more').hidden = g.children.length >= count;
  document.querySelectorAll('.chips button').forEach(b => b.setAttribute('aria-pressed', b.dataset.c === filters.c));
}

const V = {
  async home() {
    document.title = 'BilliardXchange'; const f = filters;
    main.innerHTML = `<section class="hero"><div class="w"><div class="txt"><h1>Pool gear you can trust before it ships</h1><p>Every listing is approved by a person, and every flaw needs its own photo.</p><form id="sf"><input id="q" type="search" aria-label="Search listings" placeholder="Cue, maker, joint, or tip" value="${esc(f.q)}"><button class="go">Search</button></form></div></div>${HERO}</section>
<section class="w sec" id="shop"><div class="chips" role="group" aria-label="Category"><button data-act="cat" data-c="">All</button>${Object.keys(CATS).map(c => `<button data-act="cat" data-c="${c}">${c}</button>`).join('')}</div>
<div class="bar"><label>Condition<select id="b-cond" data-b="cond">${opts([['', 'Any'], ...Object.keys(COND).map(c => [c, c])], f.cond)}</select></label><label>Price<select id="b-max" data-b="max">${opts([['', 'Any'], [100, 'Under $100'], [250, 'Under $250'], [500, 'Under $500'], [1500, 'Under $1,500'], [5000, 'Under $5,000']], f.max)}</select></label><label>Delivery<select id="b-get" data-b="get">${opts([['', 'Any'], ['1', 'Local pickup']], f.get)}</select></label><label>Sort by<select id="b-sort" data-b="sort">${opts([['new', 'Newest'], ['low', 'Lowest price'], ['high', 'Highest price']], f.sort)}</select></label></div>
<div id="spec"></div><h2 id="count" role="status"></h2><div class="grid" id="grid"></div><div><button id="more" data-act="more" hidden>Show more</button></div></section>
<section class="how"><div class="w sec"><h2>Fair for buyers and sellers</h2><div class="steps">${[['check', 'Approved by a person', 'Someone on our team reviews every listing before it goes live.'], ['flaw', 'Every flaw gets a photo', 'Sellers must list all known flaws and add a photo of each one. No photo, no listing.'], ['hold', '3 days to check it', 'When checkout opens, we will hold the payment while the buyer looks the item over. The seller gets paid when the buyer approves it, or 3 days after delivery if no problem is reported.']].map(([n, h, p]) => `<div>${ICONS[n]}<h3>${h}</h3><p>${p}</p></div>`).join('')}</div></div></section>`;
    await grid();
  },
  async listing(id, ok) {
    const r = /^\d{1,15}$/.test(id) && await run(db.from('listings').select(LISTING).eq('id', id).maybeSingle()); if (!ok()) return;
    if (!r) return page('Not found', '<h1>That listing is not available</h1><p>It may have sold or been taken down.</p><a href="/">Browse gear</a>');
    const l = shape(r), ph = photos(l), mine = user?.id === r.seller_id, vs = videos(l);
    page(l.t, `<a href="/">Back to all gear</a><div class="two"><div class="stack"><div class="pic" id="big">${cover(l)}</div><div class="thumbs">${ph.map((p, i) => `<button data-act="shot" data-url="${esc(p.x.url)}" data-lb="${esc(p.t)}" aria-pressed="${!i}" aria-label="${esc(p.t)}"><img src="${esc(p.x.url)}" alt=""></button>`).join('')}</div><p class="mute" id="cap">${esc(ph[0]?.t)}</p>${vs ? `<h2>Videos</h2>${vs}` : ''}<h2>Details</h2>${details(l)}<p class="pre">${esc(l.d)}</p></div>
<div class="stack stick"><div class="row"><span class="tag">${esc(l.cond)}</span><span class="mute">${condText(l)}</span></div><h1 class="lt">${esc(l.t)}</h1><div><span class="price big">${usd(l.p)}</span> <span class="mute">${shipping(l)}</span>${l.deliv === 'ship' ? '' : `<p>${esc(pickup(l))}</p>`}</div>
${r.status === 'live' ? '' : `<p><b>${STATUS[r.status]}.</b>${r.status === 'sold' ? '' : ' Only the seller and our team can see this.'}</p>`}${mine && r.status !== 'sold' ? `<a class="btn" href="/sell/${l.id}">Edit listing</a>` : r.status === 'live' ? `<div class="box"><b>Buying opens soon</b><p>Save this item and check back. Checkout is not open yet.</p><div><button class="go" data-act="save" data-id="${l.id}" data-word="1" aria-pressed="${saved.has(l.id)}">${saved.has(l.id) ? 'Saved' : 'Save item'}</button></div></div>` : ''}
${admin && r.status !== 'sold' ? deal(l) : ''}<div class="box"><h3>Disclosed flaws</h3>${flaws(l)}</div><div><h3><a href="/seller/${esc(l.seller.handle)}">${esc(l.seller.display_name)}</a></h3><span class="mute">@${esc(l.seller.handle)}${l.seller.location ? ', ' + esc(l.seller.location) : ''}</span></div></div></div>`);
  },
  async vendors(_, ok) {
    const [vs, live] = await Promise.all([run(db.from('vendors').select('*, profile:profiles(handle, location, bio)').eq('status', 'approved').order('shop_name')), run(db.from('listings').select('seller_id').eq('status', 'live').limit(1000))]); if (!ok()) return;
    page('Meet our vendors', `<div class="stack"><h1>Meet our vendors</h1><p>Only vendors we approve can sell here, and we check every listing before it goes live.</p></div>
<div class="grid vends">${vs.map(v => { const n = live.filter(l => l.seller_id === v.user_id).length; return `<article class="vend"><a class="pic" href="/seller/${esc(v.profile.handle)}" tabindex="-1" aria-hidden="true">${vendorPic(v)}</a><h2><a href="/seller/${esc(v.profile.handle)}">${esc(v.shop_name)}</a></h2><span class="mute">${v.profile.location ? esc(v.profile.location) + ', ' : ''}${n || 'nothing'} for sale</span><p class="pre">${esc(v.profile.bio)}</p></article>`; }).join('') || '<p class="full">Our first vendors are on their way.</p>'}</div>
${canSell() ? '' : '<div class="box"><h2>Want to sell here?</h2><p>We work with cue makers, shops, and sellers who stand behind what they sell.</p><div><a class="btn go" href="/apply">Apply to be a vendor</a></div></div>'}`);
  },
  apply() {
    if (vendor?.status === 'approved') return go('/account');
    const top = '<h1>Apply to be a vendor</h1>';
    if (vendor?.status === 'applied') return page('Apply', `${top}<p><b>We have your application for ${esc(vendor.shop_name)}.</b> We will email you when we have looked it over.</p><div><a class="btn" href="/">Browse gear</a></div>`);
    if (vendor?.status === 'paused') return page('Apply', '<h1>Your shop is paused</h1><p>Write to <a href="mailto:support@billiardxchange.com">support@billiardxchange.com</a> with any questions.</p>');
    if (!user) return page('Apply', `${top}<p>Tell us who you are and what you make or sell. If it is a good fit, we turn on your shop and you can start listing.</p><p>First, sign in or create a free account.</p><div class="row"><button class="go" data-act="join">Create an account</button><button data-act="join" data-in="1">Sign in</button></div>`);
    page('Apply', `${top}${vendor ? '<p><b>We did not approve your last application.</b> If something has changed, you can apply again.</p>' : ''}<form id="applyf" class="stack narrow"><h2>Your shop</h2>${shopFields(vendor, me.bio)}<h2>About you</h2>${infoFields(info)}<div><button class="go">${admin ? 'Add my shop' : 'Send application'}</button></div></form>`);
  },
  async seller(handle, ok) {
    const p = await run(db.from('profiles').select().eq('handle', handle).maybeSingle()); if (!ok()) return;
    if (!p) return page('Not found', '<h1>Seller not found</h1><a href="/">Browse gear</a>');
    const [shop, person, ls, fol] = await Promise.all([run(db.from('vendors').select().eq('user_id', p.id).eq('status', 'approved').maybeSingle()), admin ? run(db.from('seller_info').select().eq('user_id', p.id).maybeSingle()) : null, run(db.from('listings').select(LISTING).eq('seller_id', p.id).eq('status', 'live').order('live_at', { ascending: false }).limit(100)), user && user.id !== p.id ? run(db.from('follows').select().eq('seller_id', p.id)) : []]); if (!ok()) return;
    page(p.display_name, `<div class="row sp"><div class="stack" style="gap:8px">${shop?.photo_path ? `<div class="pic vpic">${vendorPic(shop)}</div>` : ''}<h1>${esc(shop?.shop_name || p.display_name)}</h1>${shop ? '<div><span class="tag">Approved vendor</span></div>' : ''}<span class="mute">@${esc(p.handle)}${p.location ? ', ' + esc(p.location) : ''}</span>${p.bio ? `<p class="pre">${esc(p.bio)}</p>` : ''}${admin ? `<span class="mute">Admin only: ${who(person)}</span>` : ''}</div>${user?.id === p.id ? '<a class="btn" href="/account">Edit profile</a>' : `<button data-act="follow" data-id="${p.id}" aria-pressed="${!!fol.length}">${fol.length ? 'Following' : 'Follow'}</button>`}</div><h2>${ls.length} for sale</h2><div class="grid">${ls.map(r => card(shape(r), saved)).join('')}</div>`);
  },
  async sell(id, ok) {
    if (!user) return signIn(); if (!canSell()) return go('/apply');
    document.title = 'Sell | BilliardXchange'; if (!id) return sell.pickCategory(main);
    await sell.edit(main, id, user, admin); if (!ok()) return;
  },
  async account(_, ok) {
    if (!user) return signIn();
    const [mine, sv] = await Promise.all([run(db.from('listings').select(LISTING).eq('seller_id', user.id).order('updated_at', { ascending: false })), saved.size ? run(db.from('listings').select(LISTING).in('id', [...saved]).eq('status', 'live')) : []]); if (!ok()) return;
    page('My locker', `<div class="row sp"><h1>My locker</h1><button data-act="signout">Sign out</button></div>
<div><div class="row sp" style="margin-bottom:16px"><h2>Selling</h2>${canSell() ? '<a class="btn go" href="/sell">List an item</a>' : '<a class="btn" href="/apply">Apply to be a vendor</a>'}</div>${mine.map(shape).map(l => `<div class="item"><div class="pic">${cover(l)}</div><div><h3>${l.t ? `<a href="/listing/${l.id}">${esc(l.t)}</a>` : `Untitled ${l.c.toLowerCase()} listing`}</h3><div class="row"><span class="tag ${l.status === 'fixes' ? 'warn' : ''}">${STATUS[l.status]}</span>${l.p ? `<span>${usd(l.p)}</span>` : ''}</div>${l.status === 'fixes' ? `<p>Reviewer: ${esc(l.row.reviewer_note)}</p>` : ''}${l.status === 'sold' ? '' : `<div class="row"><a class="btn" href="/sell/${l.id}">${l.status === 'draft' ? 'Finish listing' : 'Edit'}</a><button data-act="copy" data-id="${l.id}">Copy</button>${l.status === 'removed' ? '' : `<button data-act="remove" data-id="${l.id}">Remove</button>`}</div>`}</div></div>`).join('') || `<p>${canSell() ? 'You have not listed anything yet.' : vendor?.status === 'applied' ? 'We are looking over your application. We will email you soon.' : 'Only approved vendors can sell here.'}</p>`}</div>
<div><h2 style="margin-bottom:16px">Saved</h2><div class="grid">${sv.map(r => card(shape(r), saved)).join('') || '<p class="full">Tap the heart on an item to save it here.</p>'}</div></div>
${vendor?.status === 'approved' ? `<form id="shopf" class="stack narrow"><h2>Your shop</h2><p class="mute">This shows on the <a href="/vendors">Meet our vendors</a> page.</p>${shopFields(vendor, me.bio, !admin)}<div><button class="go">Save shop</button></div></form>` : admin ? '<div class="stack"><h2>Your shop</h2><p>You are not on the Meet our vendors page yet.</p><div><a class="btn" href="/apply">Add my shop</a></div></div>' : ''}
${info || canSell() ? `<form id="inf" class="stack narrow"><h2>Your seller details</h2><p class="mute">${info ? 'Private.' : 'Private. You need these before you can send a listing for review.'}</p>${infoFields(info)}<div><button class="go">Save details</button></div></form>` : ''}
<form id="pf" class="stack narrow"><h2>Public profile</h2><p class="mute">Anyone can see this. Leave out your address and phone number.</p>${admin ? `<label>Public name<input id="p-name" required maxlength="40" value="${esc(me.display_name)}"></label>` : `<p>People see you as <b>${esc(me.display_name)}</b>${me.location ? `, ${esc(me.location)}` : ''}.</p>`}<label>Handle<input id="p-handle" required pattern="[a-z0-9_]{3,24}" title="3 to 24 lowercase letters, numbers, or underscores" autocapitalize="none" value="${esc(me.handle)}"></label>${vendor?.status === 'approved' ? '' : `<label>About you<textarea id="p-bio" maxlength="500">${esc(me.bio)}</textarea></label>`}<div><button class="go">Save profile</button></div></form>`);
  },
  async review(_, ok) {
    if (!user) return signIn(); if (!staff) return page('Not found', '<h1>Page not found</h1><a href="/">Browse gear</a>');
    const q = (await run(db.from('listings').select(LISTING).eq('status', 'pending').order('updated_at').limit(30))).map(shape), people = admin && q.length ? await run(db.from('seller_info').select().in('user_id', q.map(l => l.row.seller_id))) : [];
    const shops = admin ? await run(db.from('vendors').select('*, profile:profiles(handle, bio)').order('created_at')) : [], asks = shops.filter(v => v.status === 'applied'), whos = asks.length ? await run(db.from('seller_info').select().in('user_id', asks.map(v => v.user_id))) : []; if (!ok()) return;
    page('Review desk', `<h1>Review desk</h1>${asks.length ? `<h2>${asks.length} vendor ${asks.length === 1 ? 'application' : 'applications'}</h2>${asks.map(v => `<div class="box"><h3>${esc(v.shop_name)}</h3><span>${who(whos.find(p => p.user_id === v.user_id))}</span><p class="pre">${esc(v.profile.bio)}</p>${v.photo_path ? `<div class="pic vpic">${vendorPic(v)}</div>` : ''}<div class="row"><button class="go" data-act="vendor" data-id="${v.user_id}" data-to="approved">Approve vendor</button><button data-act="vendor" data-id="${v.user_id}" data-to="declined">Decline</button></div></div>`).join('')}` : ''}<h2>${q.length === 30 ? 'Next 30' : q.length} waiting for review</h2>${q.map(l => {
      const fl = [...odd(l)]; if (nat(l)) fl.push('Natural material is listed. The seller could not identify it. Look closely at the photos: ivory cannot be listed.');
      if (/unbranded|unknown/i.test(l.maker)) fl.push('No maker is named.'); if (/balabushka/i.test([l.t, l.maker, l.d].join(' '))) fl.push('It is called a Balabushka. Make sure it is not a GB production cue.'); if (ivory({ t: l.maker, d: Object.values(l.extra).join(' ') })) fl.push('Ivory is mentioned.');
      if (l.row.seller_pays_escrow) fl.push('The seller is paying for BX Inspection.'); const own = l.row.seller_id === user.id;
      return `<div class="two rv"><div class="stack"><div class="shots">${photos(l).map(p => `<div><button class="zoom pic" data-act="zoom" data-url="${esc(p.x.url)}" data-lb="${esc(p.t)}" aria-label="Enlarge ${esc(p.t)}"><img src="${esc(p.x.url)}" alt=""></button><span class="mute">${esc(p.t)}</span></div>`).join('')}</div>${videos(l)}</div><div class="stack"><div><h3>${esc(l.t)}</h3><span class="mute">${esc(l.seller.display_name)}, ${usd(l.p)}, ${esc(l.cond)}, ${esc([shipping(l), pickup(l)].filter(Boolean).join('. '))}</span></div>${details(l)}<p class="pre">${esc(l.d)}</p><b>Disclosed flaws</b>${flaws(l)}<div class="box"><b>${fl.length ? 'Look closer' : 'No automatic flags'}</b>${fl.map(f => `<span>${f}</span>`).join('')}</div>${admin ? `<div class="box"><b>Seller, admin only</b><span>${who(people.find(p => p.user_id === l.row.seller_id))}</span></div>${deal(l)}` : ''}${own && !admin ? '<p>This is your own listing, so someone else has to review it.</p>' : `<div class="row"><button class="go" data-act="approve" data-id="${l.id}">Approve</button>${own ? `<a class="btn" href="/sell/${l.id}">Edit</a>` : `<button data-act="fix" data-id="${l.id}">Ask for changes</button>`}</div>`}</div></div>`; }).join('') || '<p>The queue is clear.</p>'}${admin ? `<h2>Vendors</h2>${shops.filter(v => v.status !== 'applied').map(v => `<div class="row sp vrow"><div><b><a href="/seller/${esc(v.profile.handle)}">${esc(v.shop_name)}</a></b> <span class="tag">${{ approved: 'Approved', paused: 'Paused', declined: 'Declined' }[v.status]}</span></div><div class="row"><button data-act="editshop" data-id="${v.user_id}">Edit</button>${v.status === 'approved' ? v.user_id === user.id ? '' : `<button data-act="vendor" data-id="${v.user_id}" data-to="paused">Pause</button>` : `<button data-act="vendor" data-id="${v.user_id}" data-to="approved">Approve</button>`}</div></div>`).join('') || '<p>No vendors yet.</p>'}` : ''}`);
  },
  privacy() { page('Privacy policy', PRIVACY); },
  signin() {
    if (user) return go('/account');
    const up = location.hash === '#new';
    page(up ? 'Create account' : 'Sign in', `<form id="${up ? 'signup' : 'signinf'}" class="stack narrow"><h1>${up ? 'Create your account' : 'Sign in'}</h1><label>Email<input id="a-email" type="email" autocomplete="email" required></label><label>Password<input id="a-pass" type="password" autocomplete="${up ? 'new-password' : 'current-password'}" minlength="${up ? 10 : 1}" required>${up ? '<span class="mute" style="font-weight:400">At least 10 characters</span>' : ''}</label>${up ? '<p class="mute">Read our <a href="/privacy" target="_blank">privacy policy</a> to see how we handle your information.</p>' : ''}<p id="a-err" class="flaw" role="alert"></p><button class="go">${up ? 'Create account' : 'Sign in'}</button><div class="row sp"><a href="/signin${up ? '' : '#new'}">${up ? 'I already have an account' : 'Create an account'}</a>${up ? '' : '<button type="button" class="link" data-act="forgot">Forgot your password?</button>'}</div></form>`);
  },
  reset() {
    if (!user) return page('Reset password', '<h1>This link has expired</h1><p>Go to the sign-in page and ask for a new one.</p><a href="/signin">Sign in</a>');
    page('New password', '<form id="newpass" class="stack narrow"><h1>Choose a new password</h1><label>New password<input id="a-pass" type="password" autocomplete="new-password" minlength="10" required><span class="mute" style="font-weight:400">At least 10 characters</span></label><button class="go">Save password</button></form>');
  }
};
async function route() {
  const my = ++turn, ok = () => my === turn, [, a, b] = location.pathname.split('/'), name = a || 'home';
  nav();
  if (name !== 'home' && name !== 'signin') main.innerHTML = '<div class="w sec"><p class="mute">Loading...</p></div>';
  try { if (Object.hasOwn(V, name) && !(name === 'home' && a)) await V[name](b && decodeURIComponent(b), ok); else page('Not found', '<h1>Page not found</h1><a href="/">Browse gear</a>'); }
  catch (e) { console.error(e); if (ok()) page('Problem', `<h1>Something went wrong</h1><p>${esc(friendly(e))}</p><div><button data-act="retry">Try again</button></div>`); }
}
const ask = (h, body, btn, fn) => { dlg.innerHTML = `<form><h2 id="dt">${h}</h2>${body}<div class="row"><button class="go">${btn}</button><button type="button" data-act="close">Cancel</button></div></form>`;
  dlg.querySelector('form').onsubmit = async e => { e.preventDefault(); e.stopPropagation(); try { await fn(); dlg.close(); } catch (x) { toast(friendly(x)); } }; dlg.showModal(); };
// Admins can give one listing its own selling fee or shipping charge.
const deal = l => `<div class="box"><b>Admin only</b><span>Selling fee: ${usd(l.feeSet ?? saleFee(l.p))}${l.feeSet != null ? ', set by you' : ''}</span><span>Shipping: ${l.shipSet != null ? usd(l.shipSet) + ', set by you' : 'normal'}</span><div><button data-act="deal" data-id="${l.id}">Change fee or shipping</button></div></div>`;
const vendorPic = v => v.photo_path ? `<img src="${esc(fileUrl(v.photo_path))}" alt="" loading="lazy">` : `<span class="letter" aria-hidden="true">${esc([...v.shop_name][0].toUpperCase())}</span>`;
const shopFields = (v, about, lock) => `<label>Shop name<input id="v-shop" required minlength="2" maxlength="40" value="${esc(v?.shop_name)}" ${lock ? 'readonly' : ''}>${lock ? '<span class="mute" style="font-weight:400">To change this, write to support@billiardxchange.com.</span>' : ''}</label><label>What do you make or sell?<textarea id="v-about" required minlength="10" maxlength="500">${esc(about)}</textarea><span class="mute" style="font-weight:400">Everyone can read this. Leave out your address and phone number.</span></label><label>Photo of you, your shop, or your work, optional<input id="v-photo" type="file" accept="image/*"></label>`;
async function saveShop(id, old) {
  const f = $('#v-photo').files[0], photo = f ? await addPhoto(user.id, f) : null;
  try { await run(db.rpc('save_vendor', { who: id, shop: $('#v-shop').value, about: $('#v-about').value, photo })); } catch (e) { if (photo) await dropPhoto(photo); throw e; }
  if (photo && old?.startsWith(user.id)) await dropPhoto(old);
  if (id === user.id) [me, vendor] = await Promise.all([run(db.from('profiles').select().eq('id', id).single()), run(db.from('vendors').select().eq('user_id', id).single())]);
}
// Private details every seller gives once. Buyers see only the shop name and state.
const phoneText = p => p ? `(${p.slice(0, 3)}) ${p.slice(3, 6)}-${p.slice(6)}` : '';
const infoFields = i => `<div class="form"><label>First name<input id="i-first" autocomplete="given-name" required maxlength="30" value="${esc(i?.first_name)}"></label><label>Last name<input id="i-last" autocomplete="family-name" required maxlength="40" value="${esc(i?.last_name)}"></label></div><label>Phone number<input id="i-phone" type="tel" autocomplete="tel-national" required value="${esc(phoneText(i?.phone))}"></label><div class="form"><label>City<input id="i-city" autocomplete="address-level2" required minlength="2" maxlength="60" value="${esc(i?.city)}"></label><label>State<select id="i-state" required>${opts([['', 'Choose one'], ...STATES.map(s => [s, s])], i?.state || '')}</select></label></div><label class="ck"><input type="checkbox" id="i-adult" required ${i ? 'checked' : ''}>I am 18 or older</label><p class="mute">Buyers see your shop name and state. Your full name, phone number, and city stay private between you and our site admins. Read our <a href="/privacy" target="_blank">privacy policy</a>.</p>`;
async function saveInfo() {
  const v = id => $(id).value.trim(), phone = v('#i-phone').replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
  if (phone.length !== 10) { $('#i-phone').focus(); throw new Error('Type your 10-digit phone number, with the area code.'); }
  if (!v('#i-first') || !v('#i-last') || v('#i-city').length < 2) throw new Error('Fill in your name and city.');
  info = await run(db.from('seller_info').upsert({ user_id: user.id, first_name: v('#i-first'), last_name: v('#i-last'), phone, city: v('#i-city'), state: v('#i-state'), is_adult: $('#i-adult').checked, updated_at: new Date().toISOString() }).select().single());
  me = await run(db.from('profiles').select().eq('id', user.id).single());
}
// Asks for the details the first time someone sends a listing for review, then carries on.
const known = next => { if (info) return true; ask('Last step: who is selling?', '<p>We ask once, so every listing has a real person behind it.</p>' + infoFields(), 'Save and send for review', async () => { await saveInfo(); await next(); }); return false; };
const who = i => i ? `${esc(i.first_name)} ${esc(i.last_name)}, ${phoneText(i.phone)}, ${esc(i.city)}, ${esc(i.state)}` : 'No seller details yet';
const setStatus = (id, status, more = {}) => run(db.from('listings').update({ status, ...more }).eq('id', id).select('id').single());

const A = {
  close: () => dlg.close(), retry: route, more: () => grid(true),
  clear() { specs = {}; filters = { q: '', c: '', cond: '', max: '', get: '', sort: 'new' }; route(); },
  cat(b) { filters.c = b.dataset.c; return grid(); },
  fopen(b) { filters.c = b.dataset.c; flt.innerHTML = drawer(filters.c, specs); flt.showModal(); return grid(); },
  fclose: () => flt.close(),
  fclear() { specs = {}; if (flt.open) flt.innerHTML = drawer(filters.c, specs); return grid(); },
  untag(b) { drop(specs, b.dataset.k, b.dataset.v); return grid(); },
  shot(b) { $('#big').innerHTML = `<img src="${esc(b.dataset.url)}" alt="${esc(b.dataset.lb)}">`; $('#cap').textContent = b.dataset.lb; document.querySelectorAll('.thumbs button').forEach(x => x.setAttribute('aria-pressed', x === b)); },
  zoom(b) { dlg.innerHTML = `<div class="stack"><h2 id="dt">${esc(b.dataset.lb)}</h2><img src="${esc(b.dataset.url)}" alt="${esc(b.dataset.lb)}"><button data-act="close">Close</button></div>`; dlg.showModal(); },
  async save(b) {
    if (!user) return signIn(); const id = +b.dataset.id, on = saved.has(id);
    await run(on ? db.from('saves').delete().eq('listing_id', id) : db.from('saves').insert({ listing_id: id })); on ? saved.delete(id) : saved.add(id);
    b.setAttribute('aria-pressed', !on); if (b.dataset.word) b.textContent = on ? 'Save item' : 'Saved'; if (location.pathname === '/account') return route();
  },
  async follow(b) { if (!user) return signIn(); const on = b.getAttribute('aria-pressed') === 'true', id = b.dataset.id; await run(on ? db.from('follows').delete().eq('seller_id', id) : db.from('follows').insert({ seller_id: id })); b.setAttribute('aria-pressed', !on); b.textContent = on ? 'Follow' : 'Following'; },
  async newlisting(b) { const r = await run(db.from('listings').insert({ category: b.dataset.c, details: ['Cues', 'Shafts'].includes(b.dataset.c) ? { n: '1' } : {} }).select('id').single()); go('/sell/' + r.id); },
  // Starts a new draft from an old listing. Anything that differs from item to item is left blank.
  async copy(b) {
    const o = await run(db.from('listings').select().eq('id', b.dataset.id).single()), details = Object.fromEntries(Object.entries(o.details).filter(([k]) => k !== 'noiv' && !/^xs\.|\.(wt|len|dia|str|jl|tl|scr|scrT|dent|dentT)$/.test(k)));
    const r = await run(db.from('listings').insert({ category: o.category, title: o.title, maker: o.maker, description: o.description, details, price_cents: o.price_cents, ship_cents: o.ship_cents, delivery: o.delivery, pickup_area: o.pickup_area, seller_pays_escrow: o.seller_pays_escrow }).select('id').single());
    go('/sell/' + r.id); toast('Copied. Add the condition, measurements, flaws, photos, and videos for this one.');
  },
  async todraft(b) { await setStatus(b.dataset.id, 'draft'); return route(); },
  remove(b) { ask('Remove this listing?', '<p>It comes off the site. You can edit it and send it for review again later.</p>', 'Remove', async () => { await setStatus(b.dataset.id, 'removed'); route(); }); },
  async approve(b) { await setStatus(b.dataset.id, 'live'); toast('Approved. The listing is live.'); return route(); },
  join(b) { sessionStorage.setItem('next', '/apply'); go(b.dataset.in ? '/signin' : '/signin#new'); },
  vendor(b) {
    const to = b.dataset.to, set = async () => { await run(db.rpc('set_vendor', { who: b.dataset.id, to_status: to })); toast({ approved: 'Approved. We emailed them.', declined: 'Declined. We emailed them.', paused: 'Paused. Their listings are off the site.' }[to]); await route(); };
    if (to === 'approved') return set();
    ask(to === 'paused' ? 'Pause this vendor?' : 'Decline this application?', to === 'paused' ? '<p>All of their listings come off the site, and they cannot list anything until you approve them again.</p>' : '<p>We will email them. They can apply again later.</p>', to === 'paused' ? 'Pause vendor' : 'Decline', set);
  },
  async editshop(b) { const v = await run(db.from('vendors').select('*, profile:profiles(bio)').eq('user_id', b.dataset.id).single()); ask('Edit shop', shopFields(v, v.profile.bio), 'Save shop', async () => { await saveShop(v.user_id, v.photo_path); toast('Saved.'); route(); }); },
  fix(b) { ask('Ask for changes', '<label>What should the seller fix?<textarea id="note" required maxlength="1000"></textarea></label>', 'Send to seller', async () => { await setStatus(b.dataset.id, 'fixes', { reviewer_note: $('#note').value }); toast('Sent back to the seller.'); route(); }); },
  async deal(b) {
    await sell.flush(); const l = shape(await run(db.from('listings').select(LISTING).eq('id', b.dataset.id).single())), c = id => $(id).value.trim() === '' ? null : Math.round(+$(id).value * 100);
    ask('Change fee or shipping', `<p>Only for this listing. Leave a box blank to use the normal amount.</p><label>Selling fee ($)<input id="d-fee" type="number" min="0" step="0.01" inputmode="decimal" value="${l.feeSet ?? ''}" placeholder="Normal: ${usd(saleFee(l.p))}"><span class="mute" style="font-weight:400">Type 0 for no fee.</span></label><label>Shipping the buyer pays ($)<input id="d-ship" type="number" min="0" max="1000" step="0.01" inputmode="decimal" value="${l.shipSet ?? ''}" placeholder="Normal"><span class="mute" style="font-weight:400">Type 0 for free shipping.</span></label>`, 'Save', async () => { await run(db.rpc('set_deal', { listing: l.id, fee_cents: c('#d-fee'), ship_cents: c('#d-ship') })); toast('Saved.'); route(); });
  },
  async signout() { await db.auth.signOut(); await whoAmI(null); go('/'); },
  forgot() { ask('Reset your password', `<label>Email<input id="r-email" type="email" required value="${esc($('#a-email').value)}"></label>`, 'Send link', async () => { await run(db.auth.resetPasswordForEmail($('#r-email').value, { redirectTo: location.origin + '/reset' })); toast('If that email has an account, a link is on its way.'); }); },
  ...sell.actions, submit: b => sell.actions.submit(b, go, known)
};
const F = {
  sf() { filters.q = $('#q').value; $('#shop').scrollIntoView(); return grid(); },
  async signinf() { try { const d = await run(db.auth.signInWithPassword({ email: $('#a-email').value, password: $('#a-pass').value })); await whoAmI(d.session); go(sessionStorage.getItem('next') || '/account'); sessionStorage.removeItem('next'); } catch (e) { $('#a-err').textContent = friendly(e); } },
  async signup() { const email = $('#a-email').value; try { const d = await run(db.auth.signUp({ email, password: $('#a-pass').value, options: { emailRedirectTo: location.origin + '/account' } })); if (d.session) { await whoAmI(d.session); go(sessionStorage.getItem('next') || '/account'); return sessionStorage.removeItem('next'); } page('Check your email', `<h1>Check your email</h1><p>We sent a link to ${esc(email)}. Open it to finish creating your account. If nothing arrives, look in your spam folder, or try signing in, because you may already have an account.</p>`); } catch (e) { $('#a-err').textContent = friendly(e); } },
  async newpass() { await run(db.auth.updateUser({ password: $('#a-pass').value })); toast('Password saved.'); go('/account'); },
  async applyf() { await saveInfo(); await saveShop(user.id, vendor?.photo_path); toast(admin ? 'Your shop is up.' : 'Application sent.'); await route(); scrollTo(0, 0); },
  async shopf() { await saveShop(user.id, vendor.photo_path); toast('Your shop is saved.'); route(); },
  async inf() { try { await saveInfo(); toast('Your details are saved.'); route(); } catch (e) { toast(friendly(e)); } },
  async pf() { try { me = await run(db.from('profiles').update({ ...(admin ? { display_name: $('#p-name').value.trim() } : {}), handle: $('#p-handle').value.trim(), ...($('#p-bio') ? { bio: $('#p-bio').value.trim() || null } : {}) }).eq('id', user.id).select().single()); toast('Profile saved.'); } catch (e) { toast(e.code === '23505' ? 'That handle is taken. Try another.' : friendly(e)); } }
};
const guard = async f => { try { await f(); } catch (e) { console.error(e); toast(friendly(e)); } };
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (b) return guard(() => A[b.dataset.act](b));
  const a = e.target.closest('a[href^="/"]'); if (!a || a.target || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
  e.preventDefault(); guard(async () => { if (sell.unsaved()) await sell.flush(); go(a.getAttribute('href')); main.focus({ preventScroll: true }); });
});
document.addEventListener('submit', e => { e.preventDefault(); const f = F[e.target.id]; if (!f) return; const b = e.target.querySelector('button.go'); b.disabled = true; guard(f).finally(() => b.disabled = false); });
main.addEventListener('input', e => { const t = e.target; if (t.dataset.b) { filters[t.dataset.b] = t.value; guard(() => grid()); } else if (t.type !== 'file') sell.onInput(t); });
main.addEventListener('change', e => { if (e.target.type === 'file' && e.target.id !== 'v-photo') sell.onFile(e.target); });
let typing;
flt.addEventListener('input', e => { change(filters.c, specs, e.target); clearTimeout(typing); typing = setTimeout(() => guard(() => grid()), 250); });
flt.addEventListener('click', e => { if (e.target === flt) flt.close(); });
addEventListener('popstate', () => guard(async () => { if (sell.unsaved()) await sell.flush(); route(); }));
addEventListener('beforeunload', e => { if (sell.unsaved()) e.preventDefault(); });

const { data: { session } } = await db.auth.getSession();
try { await whoAmI(session); } catch (e) { console.error(e); }
db.auth.onAuthStateChange((ev, s) => { if (ev === 'PASSWORD_RECOVERY') setTimeout(async () => { await whoAmI(s); go('/reset'); }); else if (ev === 'SIGNED_OUT' && user) setTimeout(async () => { await whoAmI(null); route(); }); });
route();
