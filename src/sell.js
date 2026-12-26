import { esc, SIMPLE, condOf, DELIVERY, CATS, PICK, CASE, makersFor, TOLTXT, hasQ, groups, val, ivory, noFlaw, flawSlots, extras, rollSlots, saleFee, MIN_FEE, WINDOW, ownShip } from './rules.js';
import { db, run, $, usd, opts, toast, friendly, shape, LISTING } from './lib.js';
import { addMedia, removeMedia } from './media.js';

let L, uid, boss = false, timer, tip = null, saving = Promise.resolve(), dirty = false;
const cents = v => { const n = Math.round(+v * 100); return v === '' || v == null || !isFinite(n) ? null : n; };
const feeOf = () => L.feeSet ?? saleFee(L.p);
const extraKeys = c => CATS[c].spec.slice(1);

// A list to choose from, plus Other, which opens a box to type in. Used for makers and case details.
const listed = (a, v) => a.find(x => x.toLowerCase() === (v || '').trim().toLowerCase());
const other = (key, a, v) => !!a && !listed(a, v) && !!(L.oth[key] || v?.trim());
const listBox = (id, key, label, a, v, attr) => { const o = other(key, a, v);
  return `<label>${esc(label)}<select id="${id}" data-pk="${esc(key)}">${opts([['', a.length ? 'Choose one' : 'First choose production or custom'], ...a.map(x => [x, x]), ...(a.length && key !== 'Case type' ? [['Other', 'Other']] : [])], o ? 'Other' : listed(a, v) || '')}</select></label>${o ? `<label>${esc(label)}, if not listed<input id="${id}-o" ${attr} maxlength="80" value="${esc(v)}" placeholder="Write Unknown if you are not sure"></label>` : ''}`; };
const makers = () => makersFor(L.c, L.q), makerId = () => 'f-maker' + (other('maker', makers(), L.maker) ? '-o' : ''), extraId = i => { const k = extraKeys(L.c)[i]; return 'x' + i + (L.c === 'Cases' && other(k, CASE[k], L.extra[k]) ? '-o' : ''); };
function lists() {
  $('#makerbox').innerHTML = makers() ? listBox('f-maker', 'maker', 'Maker', makers(), L.maker, 'data-f="maker"') : `<label>Maker<input id="f-maker" data-f="maker" maxlength="80" value="${esc(L.maker)}" placeholder="Write Unknown if you are not sure"></label>`;
  if ($('#extras')) $('#extras').innerHTML = extraKeys(L.c).map((k, i) => L.c === 'Cases' ? listBox('x' + i, k, k, CASE[k], L.extra[k], `data-x="${esc(k)}"`) : `<label>${esc(k)}<input id="x${i}" data-x="${esc(k)}" maxlength="80" value="${esc(L.extra[k])}"></label>`).join('');
}

export function pickCategory(main) {
  main.innerHTML = `<div class="w sec"><h1>List an item</h1><p>What are you selling? You can save your listing as a draft and finish it later.</p><div class="cats">${Object.keys(CATS).map(c => `<button data-act="newlisting" data-c="${c}">${c}</button>`).join('')}</div></div>`;
}
export async function edit(main, id, user, admin) {
  boss = admin; uid = user.id; dirty = false; tip = null;
  const r = await run(db.from('listings').select(LISTING).eq('id', id).maybeSingle());
  if (!r || r.seller_id !== uid) { main.innerHTML = '<div class="w sec"><h1>Listing not found</h1><a href="/account">Go to my locker</a></div>'; return; }
  L = shape(r); L.oth = {}; L.price = r.price_cents ? r.price_cents / 100 : ''; L.ship = r.ship_cents != null ? r.ship_cents / 100 : ''; L.ins = r.will_insure; L.esc = r.seller_pays_escrow;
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
  main.innerHTML = `<div class="w sec"><div class="stack" style="gap:10px"><h1>${esc(c)}: edit your listing</h1><p>A reviewer checks every listing before it goes live. Your work is saved as you go.</p>${L.status === 'fixes' ? `<div class="box"><b>The reviewer asked for changes</b><p>${esc(L.row.reviewer_note)}</p></div>` : ''}${hasQ(c) ? `<p>If your item goes through BX Inspection, our measurements must match yours: ${TOLTXT}.</p>` : ''}</div>
<div class="two"><form class="stack" id="lf"><div class="form"><label class="full">Title<input id="f-t" data-f="t" maxlength="80" value="${esc(L.t)}" placeholder="Maker, model, and what it is"></label>${c === 'Cues' ? `<label>Production or custom?<select id="q-kind" data-q="kind">${opts([['', 'Choose one'], ['Production', 'Production: made by a big brand'], ['Custom', 'Custom: made by a custom cue maker']], L.q.kind || '')}</select></label>` : ''}<div id="makerbox" style="display:contents"></div><label>Condition<select id="f-cond" data-f="cond">${opts([['', 'Choose one'], ...Object.entries(condOf(c)).map(([k, v]) => [k, SIMPLE(c) ? v : k + ': ' + v])], L.cond)}</select></label></div>
<h2>${SIMPLE(c) ? 'Photos' : 'Photos and video'}</h2><div class="shots" id="photos"></div><div class="vids" id="mainvid"></div><p class="mute">We remove the hidden location data that phones add to photos and videos before anything is uploaded.</p>
<h2>Details</h2>${hasQ(c) ? '<div class="stack" id="cueq"></div><div class="stack" id="rolls"></div>' : '<div class="form" id="extras"></div>'}
<label>${SIMPLE(c) ? 'Description, optional' : 'Description'}<textarea id="f-d" data-f="d" maxlength="5000">${esc(L.d)}</textarea></label>
<label id="flawtext">${hasQ(c) ? 'Repairs, changes, or anything else' : 'Flaws, repairs, or changes'}<textarea id="f-f" data-f="f" maxlength="3000" placeholder="Write None if there are none">${esc(L.f)}</textarea><span class="mute" style="font-weight:400">List everything, and add a photo of each flaw. If an inspection finds an issue you left out, the buyer can ask for a lower price or decline the item, and you cover the return shipping.</span></label><div class="stack" id="flawpics"></div>
<h2>Price and shipping</h2><div class="form"><label>Price ($)<input id="f-price" data-f="price" type="number" min="1" max="100000" step="0.01" inputmode="decimal" value="${esc(L.price)}"></label><label>How can the buyer get it?<select id="f-deliv" data-f="deliv">${opts(Object.entries(DELIVERY), L.deliv)}</select></label><label id="areabox">Pickup area<input id="f-area" data-f="area" maxlength="60" value="${esc(L.area)}" placeholder="City and state only, not your address"></label><label id="escbox">BX Inspection<select id="f-esc" data-f="esc">${opts([['', 'Leave it up to the buyer'], ['1', 'Include it, I pay the $200']], L.esc ? '1' : '')}</select></label><div class="full box" id="shipbox"></div></div></form><div class="box stick" id="side"></div></div></div>`;
  lists(); media(); if (hasQ(c)) questions(); side(); new ResizeObserver(placeTip).observe($('#lf'));
}
function media() {
  $('#photos').innerHTML = CATS[L.c].shots.map((s, i) => shot('photo', 'p' + i, SIMPLE(L.c) && i ? s + ', optional' : s, L.m.photo['p' + i])).join('');
  $('#mainvid').innerHTML = SIMPLE(L.c) ? '' : vid('video', 'main', 'Video of the item, up to 30 seconds, optional', L.m.video.main);
}
function questions() {
  $('#cueq').innerHTML = Object.entries(PICK).map(([k, a]) => `<datalist id="pk-${k}">${a.map(x => `<option value="${esc(x)}">`).join('')}</datalist>`).join('') + groups(L.c, L.q).map(g => `<fieldset><legend>${g.t}</legend>${g.h ? `<p class="mute">${g.h}</p>` : ''}<div class="form">${g.f.map(f => {
    const id = 'q-' + f.k.replace('.', '-'), v = val(L.q, f), a = `id="${id}" data-q="${f.k}"`;
    return `<label><span>${f.l}${f.opt ? '<span class="mute" style="font-weight:400"> Optional</span>' : ''}</span>${f.t === 'yn' || f.t === 'sel' ? `<select ${a}>${opts([...(f.k === 'n' ? [] : [['', 'Choose one']]), ...(f.o || ['Yes', 'No']).map(x => [x, f.k === 'n' && x === '0' ? 'None, butt only' : f.k === 'n' && x === '4' ? '4+' : x])], v)}</select>` : f.t === 'num' ? `<input ${a} type="number" min="0" max="999" step="0.01" inputmode="decimal" value="${esc(v)}">` : `<input ${a} maxlength="200" ${f.s ? `list="pk-${f.s}"` : ''} placeholder="${f.p || (f.s ? 'Pick one or type your own' : '')}" value="${esc(v)}">`}</label>`;
  }).join('')}</div>${g.i > 0 ? `<div><button type="button" data-act="copyshaft" data-i="${g.i}">Copy answers from shaft 1</button></div>` : ''}</fieldset>`).join('');
}
// Redraws a block only when what it shows has changed, so typing is never interrupted.
const once = (el, sig, html) => { if (!el || el.dataset.sig === sig) return; el.dataset.sig = sig; el.innerHTML = html; };
const has = o => Object.entries(o).map(([k, v]) => k + v.id).join();
function side() {
  const simple = SIMPLE(L.c), pick = L.deliv === 'pickup';
  if (simple || pick) L.esc = false; if (simple && L.cond === 'New') L.f = '';
  $('#areabox').hidden = L.deliv === 'ship'; $('#escbox').hidden = simple || pick; $('#f-esc').value = L.esc ? '1' : ''; $('#flawtext').hidden = simple && L.cond !== 'Good'; if (!L.f) $('#f-f').value = '';
  L.p = +L.price || 0; const own = !L.esc && !pick && ownShip(L.c, L.p), mode = pick ? 'pickup' : L.esc ? 'esc' : own ? (L.p >= WINDOW.OWN_SHIP ? 'own' : 'ownlow') : 'flat';
  const ownBox = must => `<h3>Your shipping charge</h3><p>${['Cues', 'Shafts', 'Cases'].includes(L.c) ? 'You set the amount the buyer pays. Check the cost with your carrier first, because long boxes cost more.' : 'At $200 and up, you set the amount the buyer pays.'} ${must ? 'Insurance is required at $200 and up.' : 'Insurance is up to you under $200, but we recommend it.'} If the buyer adds BX Inspection, you ship it to us instead and cover that shipping.</p>${L.shipSet != null ? `<p><b>We set the shipping charge for this listing to ${usd(L.shipSet)}.</b></p>` : `<label>Shipping charge ($)<input id="f-ship" data-f="ship" type="number" min="0" max="1000" step="0.01" inputmode="decimal" value="${esc(L.ship)}"></label>`}<label class="ck"><input type="checkbox" id="f-ins" data-f="ins" ${L.ins ? 'checked' : ''}>I will insure the package for the full sale price${must ? '' : ', optional'}</label>`;
  once($('#shipbox'), mode, { pickup: '<h3>Local pickup only</h3><p>You and the buyer meet to hand over the item. Pick a public place, such as a pool hall.</p>', esc: '<h3>Shipping with BX Inspection</h3><p>You pay to ship the item to us. The buyer pays the insured shipping from us to them. We inspect condition, and we do not authenticate the item.</p>', flat: '<h3>Flat-rate shipping</h3><p>' + (L.shipSet != null ? `We set the shipping charge for this listing to ${usd(L.shipSet)}.` : 'Items under $200 ship for $7.99, paid by the buyer.') + '</p>',
    own: ownBox(true), ownlow: ownBox(false) }[mode]);
  const fs = flawSlots(L), all = fs.length ? [...fs, ...extras(L.m.flaw).map(k => ({ k, lb: 'Another angle, optional' }))] : [];
  once($('#flawpics'), all.map(f => f.k).join() + has(L.m.flaw), all.length ? `<h3>Photos of each flaw</h3><p class="mute">Take a close-up in good light, and put a coin or ruler next to it for size. For a piece that does not roll straight, show the gap at its widest.</p><div class="shots">${all.map(f => shot('flaw', f.k, f.lb, L.m.flaw[f.k])).join('')}</div>` : '');
  const rs = rollSlots(L);
  once($('#rolls'), rs.map(f => f.k + f.lb).join() + has(L.m.roll), rs.length ? `<h3>Roll videos, optional</h3><p class="mute">A video helps your item sell. Film about 10 seconds of each piece rolling by itself on a flat surface. Get down at table level so the gap under it is easy to see.</p><div class="vids">${rs.map(f => vid('roll', f.k, f.lb, L.m.roll[f.k])).join('')}</div>` : '');

  const todo = steps(), fee = feeOf() + (L.esc ? 200 : 0), noIv = !todo.some(s => s.iv);
  const list = [...new Set(todo.map(s => s.sec))].map(sec => { const a = todo.filter(s => s.sec === sec), left = a.filter(s => !s.ok); return [sec, a.length - left.length, a.length, left[0]]; });
  const line = (a, b) => `<div><span>${a}</span><span>${b}</span></div>`;
  $('#side').innerHTML = `<h2>Ready for review?</h2><ul class="todo">${list.map(([t, k, n, s]) => `<li class="${s ? '' : 'ok'}">${s ? `<button type="button" class="jump" data-act="showstep" data-id="${s.id}">${t}${n > 1 ? `, ${k} of ${n}` : ''}</button>` : `${t}<span class="mute">done</span>`}</li>`).join('')}</ul><div class="sum">${line('Your price', usd(L.p))}${L.feeSet != null ? line('Selling fee, special rate', usd(L.feeSet)) : L.p > 2000 ? line('10% of the first $2,000', usd(200)) + line(`6% of the other ${usd(L.p - 2000)}`, usd(saleFee(L.p) - 200)) : line(L.p > 0 && L.p * .1 < MIN_FEE ? 'Selling fee, minimum' : 'Selling fee, 10%', usd(saleFee(L.p)))}${L.esc ? line('BX Inspection', usd(200)) : ''}<div class="tot"><span>You keep</span><span>${L.p > fee ? usd(L.p - fee) : usd(0)}</span></div></div>${!noIv ? '<p class="flaw"><b>Ivory cannot be sold here.</b> Items with any ivory parts are not allowed, however they are described.</p>' : ''}<button class="go" data-act="submit">Send for review</button>${boss ? `<button type="button" data-act="deal" data-id="${L.id}">Change fee or shipping</button>` : ''}<p class="mute" id="saved">${dirty ? 'Saving...' : 'Draft saved'}</p>`;
  placeTip();
}

// Everything a listing needs, in the order it appears on the page. Each step names its field and says what to do in plain words.
function steps() {
  const out = [], simple = SIMPLE(L.c), add = (sec, id, ok, t, h = '') => out.push({ sec, id, ok: !!ok, t, h }), low = s => s[0].toLowerCase() + s.slice(1);
  add('Title, maker, and condition', 'f-t', L.t.trim().length > 7, 'Give it a title', 'Write the maker, the model, and what it is. Use at least 8 letters.');
  if (L.c === 'Cues') add('Title, maker, and condition', 'q-kind', L.q.kind, 'Production or custom?', 'Pick Production for a big brand, such as Predator or McDermott. Pick Custom for a custom cue maker.');
  add('Title, maker, and condition', makerId(), L.maker.trim(), 'Tell us who made it', makers() ? 'Pick the maker. If it is not on the list, pick Other and type the name.' : 'If you are not sure, write Unknown.');
  add('Title, maker, and condition', 'f-cond', L.cond, 'Choose the condition', 'Tap the box and pick the one that fits best.');
  const ph = Object.keys(L.m.photo).length, shots = CATS[L.c].shots;
  if (simple) add('Photos', 'm-photo-p0', ph, 'Add a photo', 'Tap the box to take a photo or pick one from your phone.');
  else shots.forEach((s, i) => add('Photos', 'm-photo-p' + i, L.m.photo['p' + i], `Add a photo: ${low(s)}`, 'Tap the box to take a photo or pick one from your phone.'));
  if (hasQ(L.c)) for (const g of groups(L.c, L.q)) for (const f of g.f) if (!f.x && !(f.opt && !val(L.q, f))) {
    const v = val(L.q, f), num = f.t === 'num';
    add('Details', 'q-' + f.k.replace('.', '-'), num ? /^\d{1,3}(\.\d+)?$/.test(v) : v, `${g.t}: ${low(f.l)}`, f.t === 'yn' ? 'Choose Yes or No.' : f.t === 'sel' ? 'Tap the box and pick one.' : num ? 'Measure it and type just the number.' : /T$|^xs/.test(f.k) ? 'A few words is fine.' : 'Pick one or type your own. If you are not sure, write Unknown.');
  }
  extraKeys(L.c).forEach((k, i) => add('Details', extraId(i), (L.extra[k] || '').trim(), `Fill in: ${low(k)}`, L.c === 'Cases' ? 'Tap the box and pick one.' : 'If you are not sure, write Unknown.'));
  if (!simple) add('Description', 'f-d', L.d.trim().length >= 40, L.d.trim() ? 'Write a little more' : 'Describe your item', 'One or two sentences is plenty. How does it play, and why are you selling it?');
  if (!simple || L.cond === 'Good') add('Flaws', 'f-f', L.f.trim(), 'List any flaws or repairs', 'If there are none, just write None.');
  for (const f of flawSlots(L)) add('Flaw photos', 'm-flaw-' + f.k.replace('.', '-'), L.m.flaw[f.k], `Add a photo of this flaw: ${low(f.lb)}`, 'Get up close, in good light.');
  const fee = feeOf() + (L.esc ? 200 : 0);
  add('Price', 'f-price', L.p >= 1 && L.p <= 100000 && L.p > fee, L.p > 100000 ? 'Lower the price' : L.p >= 1 ? 'Raise the price' : 'Set your price', L.p > 100000 ? 'The most you can ask is $100,000.' : L.p >= 1 ? `It has to be more than the ${usd(fee)} in fees.` : 'Type the amount in dollars.');
  if (L.deliv !== 'ship') add('Pickup area', 'f-area', L.area.trim().length > 2, 'Say where buyers can pick it up', 'City and state only. Do not put your address.');
  if (!L.esc && L.deliv !== 'pickup' && ownShip(L.c, L.p)) {
    if (L.shipSet == null) add('Shipping', 'f-ship', L.ship !== '' && +L.ship >= 0 && +L.ship <= 1000, 'Set your shipping charge', 'This is what the buyer pays you for shipping. Type 0 for free shipping.');
    if (L.p >= WINDOW.OWN_SHIP) add('Shipping', 'f-ins', L.ins, 'Check this box about insurance', 'Items at $200 and up must be insured.');
  }
  const words = [['f-t', L.t], [makerId(), L.maker], ['f-d', L.d], ['f-f', L.f], ...Object.entries(hasQ(L.c) ? L.q : {}).map(([k, v]) => ['q-' + k.replace('.', '-'), v]), ...extraKeys(L.c).map((k, i) => [extraId(i), L.extra[k]])];
  const bad = words.find(([id, v]) => ivory({ t: v || '' }) && $('#' + id));
  if (bad) out.push({ sec: 'Remove the word ivory', id: bad[0], ok: false, iv: true, t: 'Take out the word ivory', h: 'Ivory cannot be sold here.' });
  return out;
}
// The pop-up that points at one field at a time.
function placeTip() {
  const form = $('#lf'); if (!form) return;
  form.querySelectorAll('.here').forEach(x => x.classList.remove('here')); let el = $('#tip');
  if (!tip) { el?.remove(); return; }
  const all = steps(), i = all.findIndex(s => s.id === tip && !s.ok), s = all[i], left = all.filter(x => !x.ok), field = $('#' + tip);
  if (!field) { if (left[0]) { tip = left[0].id; placeTip(); } else { tip = null; el?.remove(); } return; }
  if (!el) { el = document.createElement('div'); el.id = 'tip'; el.setAttribute('role', 'status'); form.append(el); }
  const more = left.length - (s ? 1 : 0);
  once(el, [tip, s?.t, more].join('|'), `<b>${esc(s ? s.t : left.length ? 'Got it' : 'You are all set')}</b><p>${esc(s ? s.h : left.length ? 'Tap Next to keep going.' : 'Everything is filled in.')}</p><div class="tipbar">${left.length ? (more ? `<button type="button" class="go" data-act="nextstep">${s ? 'Skip for now' : 'Next'}</button>` : '') : '<button type="button" class="go" data-act="submit">Send for review</button>'}<span>${left.length === 1 && s ? 'Last one' : left.length ? `${left.length} left` : ''}</span><button type="button" data-act="closetip">Close</button></div>`);
  const box = field.closest('label') || field; box.classList.add('here');
  const a = box.getBoundingClientRect(), f = form.getBoundingClientRect(), x = Math.max(0, Math.min(a.left - f.left, f.width - el.offsetWidth));
  el.style.left = x + 'px'; el.style.top = a.bottom - f.top + 14 + 'px'; el.style.setProperty('--arrow', Math.min(a.left - f.left - x + 22, el.offsetWidth - 34) + 'px');
}
function showStep(id) {
  tip = id; placeTip(); const field = $('#' + tip); if (!field) return;
  field.focus({ preventScroll: true }); (field.closest('label') || field).scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}
const later = () => { dirty = true; clearTimeout(timer); timer = setTimeout(() => flush().catch(e => { $('#saved') && ($('#saved').textContent = 'Not saved'); toast('Your last change was not saved. ' + friendly(e)); }), 700); };
export function flush() {
  clearTimeout(timer); if (!dirty) return saving; dirty = false;
  const keep = hasQ(L.c) ? Object.fromEntries([...(L.c === 'Cues' ? [{ k: 'kind' }] : []), ...groups(L.c, L.q).flatMap(g => g.f)].map(f => [f.k, val(L.q, f)]).filter(x => x[1])) : Object.fromEntries(Object.entries(L.extra).filter(x => x[1]?.trim()));
  const price = cents(L.price), ship = cents(L.ship), id = L.id;
  const row = { title: L.t, maker: L.maker, condition: L.cond || null, description: L.d, flaws: L.f, details: keep, price_cents: price >= 100 && price <= 1e7 ? price : null, ship_cents: ship != null && ship >= 0 && ship <= 1e5 ? ship : null, will_insure: !!L.ins, seller_pays_escrow: !!L.esc, delivery: L.deliv, pickup_area: L.area };
  saving = saving.catch(() => {}).then(() => run(db.from('listings').update(row).eq('id', id).select('id').single())).then(() => { if (!dirty && $('#saved')) $('#saved').textContent = 'Draft saved'; }, e => { dirty = true; throw e; });
  return saving;
}
export const unsaved = () => dirty;

export function onInput(t) {
  const D = t.dataset;
  if (D.f) { L[D.f] = D.f === 'esc' ? t.value === '1' : t.type === 'checkbox' ? t.checked : t.value; }
  else if (D.pk) {
    const v = t.value === 'Other' ? '' : t.value; L.oth[D.pk] = t.value === 'Other'; if (D.pk === 'maker') L.maker = v; else L.extra[D.pk] = v;
    lists(); ($('#' + t.id + '-o') || $('#' + t.id)).focus();
  }
  else if (D.x) L.extra[D.x] = t.value;
  else if (D.q) { const was = D.q === 'kind' && listed(makers(), L.maker); L.q[D.q] = t.value; if (D.q === 'kind') { if (was) L.maker = ''; lists(); } if (t.tagName === 'SELECT') { questions(); $('#' + t.id)?.focus(); } }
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
  showstep(b) { showStep(b.dataset.id); },
  closetip() { tip = null; placeTip(); },
  nextstep() { const all = steps(), i = all.findIndex(s => s.id === tip), s = all.slice(i + 1).find(s => !s.ok) || all.find(s => !s.ok); if (s) showStep(s.id); },
  async submit(b, go, known) {
    const miss = steps().find(s => !s.ok); if (miss) { showStep(miss.id); return; }
    if (!known(() => actions.submit(b, go, known))) return;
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
