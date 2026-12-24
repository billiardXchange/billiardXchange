// Filters for cues and shafts: one for every detail a seller has to describe.
// The website sends spec() to the find_cues database function. fits() is the same test in JavaScript.
import { esc, PICK } from './rules.js';

const STR = ['Rolls straight', 'Just joint lift', 'More than lift'], VEN = ['None', 'Black', 'White', 'Red', 'Green', 'Blue', 'Yellow', 'Orange'];
const pick = (k, l, o) => ({ k, l, o: [...o, 'Other'] }), range = (k, l) => ({ k, l, r: 1 }), only = (k, l) => ({ k, l, flag: 1 });
export const FILTERS = c => [
  { t: 'Maker and what is included', f: [{ k: 'maker', l: 'Maker', text: 1 }, { k: 'n', l: 'Number of shafts', o: c === 'Cues' ? ['0', '1', '2', '3', '4'] : ['1', '2', '3', '4'] }, only('jp', 'Joint protectors included'), ...(c === 'Cues' ? [range('tw', 'Total weight (oz)')] : [])] },
  ...(c === 'Cues' ? [{ t: 'Butt', f: [range('b.wt', 'Butt weight (oz)'), range('b.len', 'Butt length (in)'), { k: 'b.str', l: 'Butt straightness', o: STR }, only('b.scr', 'No scratches on the butt'), only('b.dent', 'No dents on the butt')] },
    { t: 'Woods, wrap, and inlays', f: [pick('w', 'Forearm wood', PICK.wood), pick('ven', 'Veneer colors', VEN), { k: 'ht', l: 'Handle', o: ['Wrap', 'Wood'] }, pick('wrap', 'Wrap type', PICK.wrap), pick('hw', 'Handle wood', PICK.wood), pick('inl', 'Inlays', PICK.inlay)] }] : []),
  { t: 'Joint and pin', f: [pick('jm', 'Joint material', PICK.joint), pick('pin', 'Pin type', PICK.pin), ...(c === 'Cues' ? [pick('pm', 'Pin material', PICK.pinM)] : [])] },
  { t: 'Shaft and tip', h: 'You will see items with at least one shaft that matches everything you pick here.', f: [range('s.dia', 'Tip diameter (mm)'), pick('s.tip', 'Tip type', PICK.tip), pick('s.fer', 'Ferrule', PICK.fer), range('s.wt', 'Shaft weight (oz)'), range('s.len', 'Shaft length (in)'), { k: 's.str', l: 'Shaft straightness', o: [STR[0], STR[1], 'Just tip lift', STR[2]] }, only('s.scr', 'No scratches on the shaft'), only('s.dent', 'No dents on the shaft')] }
];
const name = (f, v) => f.k === 'n' && v === '0' ? 'Butt only' : v;
const isSet = (f, v) => f.r ? !!(v && (v[0] || v[1])) : f.o ? !!v?.length : !!(typeof v === 'string' ? v.trim() : v);
const active = (c, F) => FILTERS(c).flatMap(g => g.f).filter(f => isSet(f, F[f.k]));

// What the person picked, in the form the search uses.
export const spec = (c, F) => Object.fromEntries(active(c, F).map(f => {
  const v = F[f.k]; if (f.flag) return [f.k, true]; if (f.text) return [f.k, v.trim()];
  if (f.r) { const [a, b] = [0, 1].map(i => v[i] === '' || v[i] == null || !isFinite(v[i]) ? null : +v[i]); return [f.k, a != null && b != null && a > b ? [b, a] : [a, b]]; }
  return [f.k, { any: v.filter(x => x !== 'Other'), ...(v.includes('Other') ? { not: f.o.filter(x => x !== 'Other') } : {}) }];
}));

const norm = s => ' ' + String(s ?? '').toLowerCase().replace(/[^a-z0-9/]+/g, ' ').trim() + ' ';
const anyOf = (vals, w) => !w || vals.map(norm).filter(v => v.trim()).some(v => w.any.some(x => v.includes(norm(x))) || (w.not && !w.not.some(x => v.includes(norm(x)))));
const within = (t, r) => !r || (/^\d{1,6}(\.\d{1,6})?$/.test(t ?? '') && (r[0] == null || +t >= r[0]) && (r[1] == null || +t <= r[1]));
const straight = (q, p) => q[p + 'str'] === 'Yes' ? STR[0] : q[p + 'str'] !== 'No' ? '' : q[p + 'jl'] === 'Yes' ? STR[1] : q[p + 'tl'] === 'Yes' ? 'Just tip lift' : STR[2];
const sum = (a, b) => /^\d{1,6}(\.\d{1,6})?$/.test(a ?? '') && /^\d{1,6}(\.\d{1,6})?$/.test(b ?? '') ? String(Math.round((+a + +b) * 1e6) / 1e6) : '';
export const fits = (maker, q, s) => {
  const n = +(q.n || 1), shafts = Object.keys(s).some(k => k[0] === 's') || s.tw;
  return norm(maker).includes(norm(s.maker).trimEnd()) && anyOf([String(n)], s.n) && (!s.jp || q.jp === 'Yes')
    && within(q['b.wt'], s['b.wt']) && within(q['b.len'], s['b.len']) && anyOf([straight(q, 'b.')], s['b.str']) && (!s['b.scr'] || q['b.scr'] === 'No') && (!s['b.dent'] || q['b.dent'] === 'No')
    && anyOf([q.w1, q.w2], s.w) && anyOf([(q.ven || '').trim() || 'None'], s.ven) && anyOf([q.ht], s.ht) && anyOf([q.ht === 'Wrap' ? q.hm : ''], s.wrap) && anyOf([q.ht === 'Wood' ? q.hm : ''], s.hw)
    && anyOf([q.inl], s.inl) && anyOf([q.jm], s.jm) && anyOf([q.pin], s.pin) && anyOf([q.pm], s.pm)
    && (!shafts || Array.from({ length: n }, (_, i) => 's' + i + '.').some(p => within(sum(q['b.wt'], q[p + 'wt']), s.tw) && within(q[p + 'wt'], s['s.wt']) && within(q[p + 'len'], s['s.len']) && within(q[p + 'dia'], s['s.dia'])
      && anyOf([q[p + 'tip']], s['s.tip']) && anyOf([q[p + 'fer']], s['s.fer']) && anyOf([straight(q, p)], s['s.str']) && (!s['s.scr'] || q[p + 'scr'] === 'No') && (!s['s.dent'] || q[p + 'dent'] === 'No')));
};

const box = (id, k, v, l, on) => `<label class="opt"><input type="checkbox" id="${id}" data-fk="${k}" data-fv="${esc(v)}" ${on ? 'checked' : ''}>${esc(l)}</label>`;
export const drawer = (c, F) => `<div class="fhead"><h2 id="flt-t">Filter ${c.toLowerCase()}</h2><button type="button" data-act="fclose" class="x" aria-label="Close filters"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg></button></div><div class="fbody">${FILTERS(c).map((g, gi) => {
  const n = g.f.filter(f => isSet(f, F[f.k])).length;
  return `<details ${gi === 0 || n ? 'open' : ''}><summary>${g.t}<span class="n" data-g="${gi}">${n || ''}</span></summary><div class="fgrp">${g.h ? `<p class="mute">${g.h}</p>` : ''}${g.f.map(f => { const v = F[f.k], id = 'fl-' + f.k.replace('.', '-');
    return f.flag ? box(id, f.k, '', f.l, v) : f.text ? `<label>${f.l}<input id="${id}" data-fk="${f.k}" maxlength="80" value="${esc(v)}"></label>`
      : f.r ? `<fieldset class="rng"><legend>${f.l}</legend>${['From', 'To'].map((t, i) => `<input id="${id}-${i}" data-fk="${f.k}" data-fi="${i}" type="number" min="0" step="any" inputmode="decimal" placeholder="${t}" aria-label="${f.l}, ${t.toLowerCase()}" value="${esc(v?.[i])}">`).join('')}</fieldset>`
      : `<fieldset class="opts"><legend>${f.l}</legend>${f.o.map((o, i) => box(`${id}-${i}`, f.k, o, name(f, o), v?.includes(o))).join('')}</fieldset>`; }).join('')}</div></details>`; }).join('')}</div><div class="ffoot"><button type="button" data-act="fclear">Clear</button><button type="button" class="go" data-act="fclose" id="flt-n">Show items</button></div>`;
// Records one change from the drawer.
export const change = (c, F, t) => {
  const { fk: k, fv, fi } = t.dataset;
  if (fi != null) { F[k] = [...(F[k] || ['', ''])]; F[k][fi] = t.value; } else if (t.type !== 'checkbox') F[k] = t.value; else if (!fv) F[k] = t.checked; else F[k] = [...(F[k] || []).filter(x => x !== fv), ...(t.checked ? [fv] : [])];
  FILTERS(c).forEach((g, i) => { const e = document.querySelector(`#flt [data-g="${i}"]`); if (e) e.textContent = g.f.filter(f => isSet(f, F[f.k])).length || ''; });
};
export const drop = (F, k, v) => { if (v && Array.isArray(F[k])) F[k] = F[k].filter(x => x !== v); else delete F[k]; };
// The button and the removable tags above the results.
export const filterBar = (c, F) => {
  if (c && c !== 'All' && c !== 'Cues' && c !== 'Shafts') return '';
  const cat = c === 'Shafts' ? 'Shafts' : 'Cues', a = c === cat ? active(c, F) : [], tag = (f, v, t) => `<button class="ftag" data-act="untag" data-k="${f.k}" data-v="${esc(v)}" aria-label="Remove filter: ${esc(t)}">${esc(t)}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>`;
  return `<button class="fopen" data-act="fopen" data-c="${cat}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7h9m6 0h3M3 17h3m6 0h9"/><circle cx="15" cy="7" r="3"/><circle cx="9" cy="17" r="3"/></svg>${c === cat ? 'All filters' : 'Filter cues by specs'}</button>`
    + a.flatMap(f => { const v = F[f.k]; return f.flag ? [tag(f, '', f.l)] : f.text ? [tag(f, '', `${f.l}: ${v}`)] : f.r ? [tag(f, '', `${f.l}: ${v[0] && v[1] ? `${v[0]} to ${v[1]}` : v[0] ? `${v[0]} or more` : `${v[1]} or less`}`)] : v.map(x => tag(f, x, `${f.l}: ${name(f, x)}`)); }).join('')
    + (a.length > 1 ? '<button class="link" data-act="fclear">Clear all</button>' : '');
};
