import { esc, condOf, CATS, rows, flawSlots, rollSlots, nat, hasQ, ownShip } from './rules.js';
import { usd } from './lib.js';

export const cover = l => { const p = l.m.photo.p0 || Object.values(l.m.photo)[0]; return p ? `<img src="${esc(p.url)}" alt="${esc(l.t || 'Listing photo')}" loading="lazy">` : ''; };
export const heart = (l, saved) => `<button class="heart" data-act="save" data-id="${l.id}" aria-pressed="${saved.has(l.id)}" aria-label="Save ${esc(l.t)}"><svg viewBox="0 0 24 24"><path d="M12 20S4 15 4 9a4.2 4.2 0 0 1 8-2 4.2 4.2 0 0 1 8 2c0 6-8 11-8 11z"/></svg></button>`;
export const card = (l, saved) => `<article class="card"><a href="/listing/${l.id}"><div class="pic">${cover(l)}</div><div class="row sp"><span class="price">${usd(l.p)}</span><span class="tag">${esc(l.cond)}</span></div><h3>${esc(l.t)}</h3><span class="mute">${esc(l.seller?.display_name)}</span>${l.deliv === 'ship' ? '' : `<span class="mute">${esc(pickup(l))}</span>`}</a>${heart(l, saved)}</article>`;
const free = l => l.shipSet === 0 || (l.shipSet == null && !l.row.seller_pays_escrow && ownShip(l.c, l.p) && l.row.ship_cents === 0);
const postage = l => l.shipSet ? `${usd(l.shipSet)} shipping` : l.row.seller_pays_escrow ? 'insured shipping, set at checkout' : !ownShip(l.c, l.p) ? '$7.99 flat-rate shipping' : `${usd((l.row.ship_cents || 0) / 100)} ${l.row.will_insure ? 'insured ' : ''}shipping`;

export const shipping = l => l.deliv === 'pickup' ? '' : free(l) ? 'with free shipping' : 'plus ' + postage(l);
export const pickup = l => l.deliv === 'ship' ? '' : `Local pickup${l.deliv === 'pickup' ? ' only' : ' available'} in ${l.area}`;
const dl = a => `<dl>${a.map(([k, v, bad]) => `<div><dt>${esc(k)}</dt><dd ${bad ? 'class="flaw"' : ''}>${esc(v)}</dd></div>`).join('')}</dl>`;
export const details = l => (nat(l) ? '<p><b>About natural material:</b> The exact material has not been identified. BilliardXchange does not test or verify it.</p>' : '')
  + dl([...(l.q?.kind ? [['Cue type', l.q.kind]] : []), ['Maker', l.maker], ...Object.entries(l.extra), ...(l.c === 'Cues' && +l.q['b.wt'] && +l.q['s0.wt'] ? [['Total weight with shaft 1', (+l.q['b.wt'] + +l.q['s0.wt']).toFixed(1) + ' oz']] : [])])
  + rows(l).map(g => `<div class="grp"><h3>${g.t}</h3>${dl(g.r.map(x => [x[1], x[2], x[3]]))}</div>`).join('');

export const flaws = l => {
  const more = Object.keys(l.m.flaw).filter(k => k[0] === 'x').map(k => ({ k, lb: 'More detail', tx: '' }));
  const list = [...flawSlots(l), ...more]; if (!list.length) return `<p>${esc(l.f) || 'None listed'}</p>`;
  return list.map(f => { const p = l.m.flaw[f.k];
    return `<div class="fl">${p ? `<button type="button" data-act="zoom" data-url="${esc(p.url)}" data-lb="${esc(f.lb)}" aria-label="Enlarge photo: ${esc(f.lb)}"><img src="${esc(p.url)}" alt=""></button>` : '<span class="mute">No photo</span>'}<div><b>${esc(f.lb)}</b><br>${esc(f.tx)}</div></div>`; }).join('');
};
export const videoList = l => [{ x: l.m.video.main, lb: 'Seller video' }, ...rollSlots(l).map(f => ({ x: l.m.roll[f.k], lb: f.lb }))].filter(v => v.x);
export const videos = l => { const a = videoList(l); return a.length ? `<div class="vids">${a.map(v => `<div><div class="vid"><video controls playsinline preload="metadata" src="${esc(v.x.url)}" aria-label="${esc(v.lb)}"></video></div><span class="mute">${esc(v.lb)}</span></div>`).join('')}</div>` : ''; };
export const photos = l => CATS[l.c].shots.map((t, i) => ({ t, x: l.m.photo['p' + i] })).filter(p => p.x);
export const condText = l => condOf(l.c)[l.cond] || '';
