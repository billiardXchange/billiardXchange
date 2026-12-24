import { esc, SIMPLE, condOf, DELIVERY, CATS, PICK, TOLTXT, hasQ, groups, val, need, ivory, noFlaw, flawSlots, extras, rollSlots, saleFee, WINDOW } from './rules.js';
import { db, run, $, usd, opts, toast, friendly, shape, LISTING } from './lib.js';
import { addMedia, removeMedia } from './media.js';

let L, uid, timer, saving = Promise.resolve(), dirty = false;
const cents = v => { const n = Math.round(+v * 100); return v === '' || v == null || !isFinite(n) ? null : n; };
const extraKeys = c => CATS[c].spec.slice(1);

export function pickCategory(main) {
  main.innerHTML = `<div class="w sec"><h1>List an item</h1><p>What are you selling? You can save your listing as a draft and finish it later.</p><div class="cats">${Object.keys(CATS).map(c => `<button data-act="newlisting" data-c="${c}">${c}</button>`).join('')}</div></div>`;
}
export async function edit(main, id, user) {
  uid = user.id; dirty = false;
  const r = await run(db.from('listings').select(LISTING).eq('id', id).maybeSingle());
  if (!r || r.seller_id !== uid) { main.innerHTML = '<div class="w sec"><h1>Listing not found</h1><a href="/account">Go to my locker</a></div>'; return; }
  L = shape(r); L.price = r.price_cents ? r.price_cents / 100 : ''; L.ship = r.ship_cents != null ? r.ship_cents / 100 : ''; L.ins = r.will_insure; L.esc = r.seller_pays_escrow;
  if (!['draft', 'fixes'].includes(r.status)) {
    main.innerHTML = `<div class="w sec"><h1>${esc(L.t)}</h1><p>${r.status === 'pending' ? 'This listing is in review.' : r.status === 'live' ? 'This listing is live.' : 'This listing is not live.'} To change it, move it back to draft. It needs to be reviewed again before it goes live.</p><div><button class="go" data-act="todraft" data-id="${id}">Move to draft and edit</button></div></div>`; return;
  }
  draw(main);
}
const shot = (kind, slot, lb, m) => `<div class="shotbox"><label class="shot ${m ? 'ok' : ''}">${m ? `<img src="${esc(m.url)}" alt="">` : ''}<span>${esc(lb)}</span><input type="file" id="m-${kind}-${slot.replace('.', '-')}" accept="image/*" data-kind="${kind}" data-slot="${slot}" aria-label="${m ? 'Replace' : 'Add'} photo: ${esc(lb)}"></label></div>`;
const vid = (kind, slot, lb, m) => m ? `<div class="stack" style="gap:8px"><div class="vid"><video controls playsinline preload="metadata" src="${esc(m.url)}" aria-label="${esc(lb)}"></video></div><span class="mute">${esc(lb)}</span><div><button type="button" data-act="rmmedia" data-kind="${kind}" data-slot="${slot}">Remove video</button></div></div>`
  : `<label class="shot" style="aspect-ratio:16/9"><span>${esc(lb)}<br><span class="mute" style="font-weight:400">Add a video</span></span><input type="file" id="m-${kind}-${slot}" accept="video/mp4,video/quicktime" data-kind="${kind}" data-slot="${slot}" aria-label="Add video: ${esc(lb)}"></label>`;

function draw(main) {
  const c = L.c;
  main.innerHTML = `<div class="w sec"><div class="stack" style="gap:10px"><h1>${esc(c)}: edit your listing</h1><p>A reviewer checks every listing before it goes live. Your work is saved as you go.</p>${L.status === 'fixes' ? `<div class="box"><b>The reviewer asked for changes</b><p>${esc(L.row.reviewer_note)}</p></div>` : ''}${hasQ(c) ? `<p>If your item goes through BX Escrow, our measurements must match yours: ${TOLTXT}.</p>` : ''}</div>
<div class="two"><form class="stack" id="lf"><div class="form"><label class="full">Title<input id="f-t" data-f="t" maxlength="80" value="${esc(L.t)}" placeholder="Maker, model, and what it is"></label><label>Maker${hasQ(c) ? `<datalist id="pk-makers">${PICK.maker.map(x => `<option value="${esc(x)}">`).join('')}</datalist>` : ''}<input id="f-maker" ${hasQ(c) ? 'list="pk-makers"' : ''} data-f="maker" maxlength="80" value="${esc(L.maker)}" placeholder="Write Unknown if you are not sure"></label><label>Condition<select id="f-cond" data-f="cond">${opts([['', 'Choose one'], ...Object.entries(condOf(c)).map(([k, v]) => [k, SIMPLE(c) ? v : k + ': ' + v])], L.cond)}</select></label></div>
<h2>${SIMPLE(c) ? 'Photos' : 'Photos and video'}</h2><div class="shots" id="photos"></div><div class="vids" id="mainvid"></div><p class="mute">We remove the hidden location data that phones add to photos and videos before anything is uploaded.</p>
<h2>Details</h2>${hasQ(c) ? '<div class="stack" id="cueq"></div><div class="stack" id="rolls"></div>' : `<div class="form">${extraKeys(c).map((k, i) => `<label>${esc(k)}<input id="x${i}" data-x="${esc(k)}" maxlength="80" value="${esc(L.extra[k])}"></label>`).join('')}</div>`}
<label>${SIMPLE(c) ? 'Description, optional' : 'Description'}<textarea id="f-d" data-f="d" maxlength="5000">${esc(L.d)}</textarea></label>
<label id="flawtext">${hasQ(c) ? 'Repairs, changes, or anything else' : 'Flaws, repairs, or changes'}<textarea id="f-f" data-f="f" maxlength="3000" placeholder="Write None if there are none">${esc(L.f)}</textarea><span class="mute" style="font-weight:400">List everything, and add a photo of each flaw. If an inspection finds an issue you left out, the buyer can ask for a lower price or decline the item, and you cover the return shipping.</span></label><div class="stack" id="flawpics"></div>
<h2>Price and shipping</h2><div class="form"><label>Price ($)<input id="f-price" data-f="price" type="number" min="1" max="100000" step="0.01" inputmode="decimal" value="${esc(L.price)}"></label><label>How can the buyer get it?<select id="f-deliv" data-f="deliv">${opts(Object.entries(DELIVERY), L.deliv)}</select></label><label id="areabox">Pickup area<input id="f-area" data-f="area" maxlength="60" value="${esc(L.area)}" placeholder="City and state only, not your address"></label><label id="escbox">BX Escrow<select id="f-esc" data-f="esc">${opts([['', 'Leave it up to the buyer'], ['1', 'Include it, I pay the $200']], L.esc ? '1' : '')}</select></label><div class="full box" id="shipbox"></div></div></form><div class="box stick" id="side"></div></div></div>`;
  media(); if (hasQ(c)) questions(); side();
}
function media() {
  $('#photos').innerHTML = CATS[L.c].shots.map((s, i) => shot('photo', 'p' + i, SIMPLE(L.c) && i ? s + ', optional' : s, L.m.photo['p' + i])).join('');
  $('#mainvid').innerHTML = SIMPLE(L.c) ? '' : vid('video', 'main', 'Video of the item, up to 30 seconds, optional', L.m.video.main);
}
function questions() {
  $('#cueq').innerHTML = Object.entries(PICK).map(([k, a]) => `<datalist id="pk-${k}">${a.map(x => `<option value="${esc(x)}">`).join('')}</datalist>`).join('') + groups(L.c, L.q).map(g => `<fieldset><legend>${g.t}</legend>${g.h ? `<p class="mute">${g.h}</p>` : ''}<div class="form">${g.f.map(f => {
    const id = 'q-' + f.k.replace('.', '-'), v = val(L.q, f), a = `id="${id}" data-q="${f.k}"`;
    return `<label>${f.l}${f.t === 'yn' || f.t === 'sel' ? `<select ${a}>${opts([...(f.k === 'n' ? [] : [['', 'Choose one']]), ...(f.o || ['Yes', 'No']).map(x => [x, f.k === 'n' && x === '0' ? 'None, butt only' : x])], v)}</select>` : f.t === 'num' ? `<input ${a} type="number" min="0" max="999" step="0.01" inputmode="decimal" value="${esc(v)}">` : `<input ${a} maxlength="200" ${f.s ? `list="pk-${f.s}"` : ''} placeholder="${f.p || (f.s ? 'Pick one or type your own' : '')}" value="${esc(v)}">`}</label>`;
  }).join('')}</div>${g.i > 0 ? `<div><button type="button" data-act="copyshaft" data-i="${g.i}">Copy answers from shaft 1</button></div>` : ''}</fieldset>`).join('');
}
// Redraws a block only when what it shows has changed, so typing is never interrupted.
const once = (el, sig, html) => { if (!el || el.dataset.sig === sig) return; el.dataset.sig = sig; el.innerHTML = html; };
const has = o => Object.entries(o).map(([k, v]) => k + v.id).join();
function side() {
  const simple = SIMPLE(L.c), pick = L.deliv === 'pickup';
  if (simple || pick) L.esc = false; if (simple && L.cond === 'New') L.f = '';
  $('#areabox').hidden = L.deliv === 'ship'; $('#escbox').hidden = simple || pick; $('#f-esc').value = L.esc ? '1' : ''; $('#flawtext').hidden = simple && L.cond !== 'Good'; if (!L.f) $('#f-f').value = '';
  L.p = +L.price || 0; const own = !L.esc && !pick && L.p >= 200, mode = pick ? 'pickup' : L.esc ? 'esc' : own ? 'own' : 'flat';
  once($('#shipbox'), mode, { pickup: '<h3>Local pickup only</h3><p>You and the buyer meet to hand over the item. Pick a public place, such as a pool hall.</p>', esc: '<h3>Shipping with BX Escrow</h3><p>You pay to ship the item to us. The buyer pays the insured shipping from us to them. We inspect condition, and we do not authenticate the item.</p>', flat: '<h3>Flat-rate shipping</h3><p>Items under $200 ship for $7.99, paid by the buyer.</p>',
    own: `<h3>Your shipping charge</h3><p>At $200 and up, you set the amount the buyer pays. Insurance is required. If the buyer adds BX Escrow, you ship it to us instead and cover that shipping.</p><label>Shipping charge ($)<input id="f-ship" data-f="ship" type="number" min="0" max="1000" step="0.01" inputmode="decimal" value="${esc(L.ship)}"></label><label class="ck"><input type="checkbox" id="f-ins" data-f="ins" ${L.ins ? 'checked' : ''}>I will insure the package for the full sale price</label>` }[mode]);
  const fs = flawSlots(L), all = fs.length ? [...fs, ...extras(L.m.flaw).map(k => ({ k, lb: 'Another angle, optional' }))] : [];
  once($('#flawpics'), all.map(f => f.k).join() + has(L.m.flaw), all.length ? `<h3>Photos of each flaw</h3><p class="mute">Take a close-up in good light, and put a coin or ruler next to it for size. For a piece that does not roll straight, show the gap at its widest.</p><div class="shots">${all.map(f => shot('flaw', f.k, f.lb, L.m.flaw[f.k])).join('')}</div>` : '');
  const rs = rollSlots(L), must = L.p >= WINDOW.ROLL_FROM;
  once($('#rolls'), must + rs.map(f => f.k + f.lb).join() + has(L.m.roll), `<h3>Roll videos, ${must ? 'required' : 'optional'}</h3><p class="mute">Film about 10 seconds of each piece rolling by itself on a flat surface. Get down at table level so the gap under it is easy to see.${must ? '' : ' Required at $200 and up.'}</p><div class="vids">${rs.map(f => vid('roll', f.k, f.lb, L.m.roll[f.k])).join('')}</div>`);

  const shots = simple ? 1 : CATS[L.c].shots.length, n = Object.keys(L.m.photo).length, q = hasQ(L.c) ? need(L.c, L.q) : [], m = q.filter(f => val(L.q, f)).length + extraKeys(L.c).filter(k => (L.extra[k] || '').trim()).length, T = q.length + extraKeys(L.c).length;
  const fee = saleFee(L.p) + (L.esc ? 200 : 0), noIv = !ivory(L) && !ivory({ t: L.maker, d: Object.values(L.extra).join(' ') });
  const list = [['Title', L.t.trim().length > 7], ['Maker', !!L.maker.trim()], ['Condition', !!L.cond], [`Photos, ${Math.min(n, shots)} of ${shots}`, n >= shots], [`Details, ${m} of ${T}`, m === T],
    ...(rs.length && must ? [[`Roll videos, ${rs.filter(f => L.m.roll[f.k]).length} of ${rs.length}`, rs.every(f => L.m.roll[f.k])]] : []), ...(simple ? [] : [['Description of 40 characters or more', L.d.trim().length >= 40]]), ...(simple && L.cond !== 'Good' ? [] : [['Flaws disclosed', !!L.f.trim()]]), ...(L.deliv === 'ship' ? [] : [['Pickup area', L.area.trim().length > 2]]),
    ...(fs.length ? [[`Flaw photos, ${fs.filter(f => L.m.flaw[f.k]).length} of ${fs.length}`, fs.every(f => L.m.flaw[f.k])]] : []), ['No ivory', noIv && (!hasQ(L.c) || L.q.noiv === 'Yes')],
    ['Price', L.p >= 1 && L.p <= 100000 && L.p > fee], ...(own ? [['Shipping charge and insurance', L.ship !== '' && +L.ship >= 0 && +L.ship <= 1000 && L.ins]] : [])];
  const line = (a, b) => `<div><span>${a}</span><span>${b}</span></div>`;
  $('#side').innerHTML = `<h2>Ready for review?</h2><ul class="todo">${list.map(([t, k]) => `<li class="${k ? 'ok' : ''}">${t}${k ? '<span class="mute">done</span>' : ''}</li>`).join('')}</ul><div class="sum">${line('Your price', usd(L.p))}${L.p > 2000 ? line('10% of the first $2,000', usd(200)) + line(`6% of the other ${usd(L.p - 2000)}`, usd(saleFee(L.p) - 200)) : line('Selling fee, 10%', usd(saleFee(L.p)))}${L.esc ? line('BX Escrow', usd(200)) : ''}<div class="tot"><span>You keep</span><span>${L.p > fee ? usd(L.p - fee) : usd(0)}</span></div></div>${!noIv || L.q?.noiv === 'No' ? '<p class="flaw"><b>Ivory cannot be sold here.</b> Items with any ivory parts are not allowed, however they are described.</p>' : ''}<button class="go" data-act="submit" ${list.every(x => x[1]) ? '' : 'disabled'}>Send for review</button><p class="mute" id="saved">${dirty ? 'Saving...' : 'Draft saved'}</p>`;
}
const later = () => { dirty = true; clearTimeout(timer); timer = setTimeout(() => flush().catch(e => { $('#saved') && ($('#saved').textContent = 'Not saved'); toast('Your last change was not saved. ' + friendly(e)); }), 700); };
export function flush() {
  clearTimeout(timer); if (!dirty) return saving; dirty = false;
  const keep = hasQ(L.c) ? Object.fromEntries(groups(L.c, L.q).flatMap(g => g.f).map(f => [f.k, val(L.q, f)]).filter(x => x[1])) : Object.fromEntries(Object.entries(L.extra).filter(x => x[1]?.trim()));
  const price = cents(L.price), ship = cents(L.ship), id = L.id;
  const row = { title: L.t, maker: L.maker, condition: L.cond || null, description: L.d, flaws: L.f, details: keep, price_cents: price >= 100 && price <= 1e7 ? price : null, ship_cents: ship != null && ship >= 0 && ship <= 1e5 ? ship : null, will_insure: !!L.ins, seller_pays_escrow: !!L.esc, delivery: L.deliv, pickup_area: L.area };
  saving = saving.catch(() => {}).then(() => run(db.from('listings').update(row).eq('id', id).select('id').single())).then(() => { if (!dirty && $('#saved')) $('#saved').textContent = 'Draft saved'; }, e => { dirty = true; throw e; });
  return saving;
}
export const unsaved = () => dirty;

export function onInput(t) {
  const D = t.dataset;
  if (D.f) { L[D.f] = D.f === 'esc' ? t.value === '1' : t.type === 'checkbox' ? t.checked : t.value; }
  else if (D.x) L.extra[D.x] = t.value;
  else if (D.q) { L.q[D.q] = t.value; if (t.tagName === 'SELECT') { questions(); $('#' + t.id)?.focus(); } }
  else return;
  later(); side();
}
export async function onFile(t) {
  const { kind, slot } = t.dataset, file = t.files[0], l = L; if (!kind || !file) return;
  const box = t.closest('label'); box.classList.add('busy'); toast('Uploading...');
  try { const m = await addMedia(l, uid, kind, slot, file); l.m[kind][slot] = { ...m, url: db.storage.from('listing-media').getPublicUrl(m.path).data.publicUrl }; toast(kind === 'photo' || kind === 'flaw' ? 'Photo added.' : 'Video added.'); }
  catch (e) { toast(friendly(e)); }
  box.classList.remove('busy'); t.value = ''; if (l === L && $('#lf')) { media(); side(); }
}
export const actions = {
  async rmmedia(b) { const { kind, slot } = b.dataset; await removeMedia(L.m[kind][slot]); delete L.m[kind][slot]; media(); side(); },
  copyshaft(b) { for (const k of Object.keys(L.q)) if (k.startsWith('s0.') && !/(scrT|dentT)$/.test(k)) L.q['s' + b.dataset.i + k.slice(2)] = L.q[k]; questions(); later(); side(); toast('Copied. Change anything that is different.'); },
  async submit(b, go) {
    b.disabled = true;
    try {
      // Photos of flaws that are no longer listed should not go public.
      const fs = flawSlots(L).map(f => f.k), rs = rollSlots(L).map(f => f.k);
      for (const [k, m] of Object.entries(L.m.flaw)) if (!(fs.includes(k) || (k[0] === 'x' && fs.length))) { await removeMedia(m); delete L.m.flaw[k]; }
      for (const [k, m] of Object.entries(L.m.roll)) if (!rs.includes(k)) { await removeMedia(m); delete L.m.roll[k]; }
      await flush(); await run(db.from('listings').update({ status: 'pending' }).eq('id', L.id).select('id').single());
      go('/account'); toast('Sent for review. We will check it before it goes live.');
    } catch (e) { b.disabled = false; throw e; }
  }
};
