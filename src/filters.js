// Filters for cues, shafts, and cases: one for every detail a seller has to describe.
// The website sends spec() to the find_cues database function. fits() is the same test in JavaScript.
import { esc, PICK, MAKERS, KINDS, CASE } from './rules.js';

const STR = ['Rolls straight', 'Just joint lift', 'More than lift'], VEN = ['None', 'Black', 'White', 'Red', 'Green', 'Blue', 'Yellow', 'Orange'];
// Sizes people pick from: [label, highest value in tenths]. Sizes are rounded to 0.1, so nothing falls between two choices.
const BANDS = { tw: [['', 169], ['17-18', 180], ['18.1-19', 190], ['19.1-20', 200], ['Over 20', 1 / 0]], 's.dia': [['Under 12', 119], ['12-12.4', 124], ['12.5-12.9', 129], ['13 and up', 1 / 0]],
  's.wt': [['Under 3.5', 34], ['3.5-3.9', 39], ['4-4.4', 44], ['4.5 and up', 1 / 0]], 's.len': [['Under 29', 289], ['29-29.4', 294], ['29.5-29.9', 299], ['30 and up', 1 / 0]] };
const size = (k, l) => ({ k, l, o: BANDS[k].map(b => b[0]).filter(Boolean) });
const pick = (k, l, o) => ({ k, l, o: [...o, 'Other'] }), range = (k, l) => ({ k, l, r: 1 }), only = (k, l) => ({ k, l, flag: 1 });
export const FILTERED = ['Cues', 'Shafts', 'Cases'];
// A maker list with "on" shows only after that cue type is picked.
export const FILTERS = c => c === 'Cases' ? [{ t: 'Maker', f: [pick('maker', 'Maker', MAKERS.Cases)] }, { t: 'Size, material, and type', f: [pick('size', 'Size (butts x shafts)', CASE['Holds (butts x shafts)']), pick('cmat', 'Material', CASE.Material), { k: 'ctype', l: 'Case type', o: CASE['Case type'] }] }] : [
  c === 'Cues' ? { t: 'Cue type, maker, and total weight', f: [{ k: 'kind', l: 'Cue type', o: KINDS }, ...KINDS.map(k => ({ ...pick('mk' + k[0], k + ' maker', MAKERS[k]), on: k })), size('tw', 'Total weight (oz)')] } : { t: 'Maker', f: [pick('maker', 'Maker', MAKERS.Shafts)] },
  ...(c === 'Cues' ? [{ t: 'Butt', f: [range('b.wt', 'Butt weight (oz)'), range('b.len', 'Butt length (in)'), { k: 'b.str', l: 'Butt straightness', o: STR }, only('b.scr', 'No scratches on the butt'), only('b.dent', 'No dents on the butt')] },
    { t: 'Woods, wrap, and inlays', f: [pick('w', 'Forearm wood', PICK.wood), pick('ven', 'Veneer colors', VEN), { k: 'ht', l: 'Handle', o: ['Wrap', 'Wood'] }, pick('wrap', 'Wrap type', PICK.wrap), pick('hw', 'Handle wood', PICK.wood), pick('inl', 'Inlays', PICK.inlay)] }] : []),
  { t: 'Joint and pin', f: [pick('jm', 'Joint material', PICK.joint), pick('pin', 'Pin type', PICK.pin), ...(c === 'Cues' ? [pick('pm', 'Pin material', PICK.pinM)] : [])] },
  ...(c === 'Shafts' ? [{ t: 'Shaft and tip', h: 'For listings with more than one shaft, one of them has to match everything you pick here.', f: [pick('s.mat', 'Shaft material', PICK.shaft), size('s.dia', 'Tip diameter (mm)'), pick('s.tip', 'Tip type', PICK.tip), pick('s.fer', 'Ferrule', PICK.fer), size('s.wt', 'Shaft weight (oz)'), size('s.len', 'Shaft length (in)'), only('s.dent', 'No dents on the shaft')] }] : [])
];
const got = (f, v) => f.o.filter(o => Array.isArray(v) && v.includes(o));
const isSet = (f, F, v = F[f.k]) => f.on && !F.kind?.includes(f.on) ? false : f.r ? !!(v && (v[0] || v[1])) : f.o ? !!got(f, v).length : !!v;
const active = (c, F) => FILTERS(c).flatMap(g => g.f).filter(f => isSet(f, F));

// What the person picked, in the form the search uses.
const choice = (f, v) => ({ any: got(f, v).filter(x => x !== 'Other'), ...(v.includes('Other') ? { not: f.o.filter(x => x !== 'Other') } : {}) });
export const spec = (c, F) => Object.fromEntries(active(c, F).filter(f => !f.on).map(f => {
  const v = F[f.k];
  // { Production: true } means any production cue. With makers picked, their choice takes the place of true.
  if (f.k === 'kind') return ['kind', Object.fromEntries(got(f, v).map(k => { const m = active(c, F).find(x => x.on === k); return [k, m ? choice(m, F[m.k]) : true]; }))]; if (f.flag) return [f.k, true];
  if (f.r) { const [a, b] = [0, 1].map(i => v[i] === '' || v[i] == null || !isFinite(v[i]) ? null : +v[i]); return [f.k, a != null && b != null && a > b ? [b, a] : [a, b]]; }
  return [f.k, choice(f, v)];
}));

const norm = s => ' ' + String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9/]+/g, ' ').trim() + ' ';
const anyOf = (vals, w) => !w || vals.map(norm).filter(v => v.trim()).some(v => w.any.some(x => v.includes(norm(x))) || (w.not && !w.not.some(x => v.includes(norm(x)))));
// Makers and case details come from a list, so they have to match exactly: Players is not Energy by Players.
const same = (v, w) => { if (!w) return true; const n = norm(v), hit = a => a.some(x => norm(x) === n); return !!n.trim() && (hit(w.any) || !!w.not && !hit(w.not)); };
const within = (t, r) => !r || (num(t) && (r[0] == null || +t >= r[0]) && (r[1] == null || +t <= r[1]));
const straight = (q, p) => q[p + 'str'] === 'Yes' ? STR[0] : q[p + 'str'] !== 'No' ? '' : q[p + 'jl'] === 'Yes' ? STR[1] : q[p + 'tl'] === 'Yes' ? 'Just tip lift' : STR[2];
const num = t => /^\d{1,6}(\.\d{1,6})?$/.test(t ?? '');
const band = (k, ...a) => { if (!a.every(num)) return ''; const x = Math.round(Math.round(a.reduce((n, v) => n + +v, 0) * 1e6) / 1e5); return BANDS[k].find(b => x <= b[1])[0]; };
export const fits = (maker, q, s) => {
  const n = +(q.n || 1), shafts = Object.keys(s).some(k => k[0] === 's') || s.tw;
  return same(maker, s.maker) && (!s.kind || (Object.hasOwn(s.kind, q.kind) && (s.kind[q.kind] === true || same(maker, s.kind[q.kind]))))
    && within(q['b.wt'], s['b.wt']) && within(q['b.len'], s['b.len']) && anyOf([straight(q, 'b.')], s['b.str']) && (!s['b.scr'] || q['b.scr'] === 'No') && (!s['b.dent'] || q['b.dent'] === 'No')
    && anyOf([q.w1, q.w2], s.w) && anyOf([(q.ven || '').trim() || 'None'], s.ven) && anyOf([q.ht], s.ht) && anyOf([q.ht === 'Wrap' ? q.hm : ''], s.wrap) && anyOf([q.ht === 'Wood' ? q.hm : ''], s.hw)
    && anyOf([q.inl], s.inl) && anyOf([q.jm], s.jm) && anyOf([q.pin], s.pin) && anyOf([q.pm], s.pm)
    && (!shafts || Array.from({ length: n }, (_, i) => 's' + i + '.').some(p => anyOf([band('tw', q['b.wt'], q[p + 'wt'])], s.tw) && ['wt', 'len', 'dia'].every(k => anyOf([band('s.' + k, q[p + k])], s['s.' + k]))
      && anyOf([q[p + 'mat']], s['s.mat']) && anyOf([q[p + 'tip']], s['s.tip']) && anyOf([q[p + 'fer']], s['s.fer']) && (!s['s.dent'] || q[p + 'dent'] === 'No')));
};

export const caseFits = (maker, q, s) => same(maker, s.maker) && same(q['Holds (butts x shafts)'], s.size) && same(q.Material, s.cmat) && same(q['Case type'], s.ctype);

const box = (id, k, v, l, on) => `<label class="opt"><input type="checkbox" id="${id}" data-fk="${k}" data-fv="${esc(v)}" ${on ? 'checked' : ''}>${esc(l)}</label>`;
export const drawer = (c, F) => `<div class="fhead"><h2 id="flt-t">Filter ${c.toLowerCase()}</h2><button type="button" data-act="fclose" class="x" aria-label="Close filters"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg></button></div><div class="fbody">${FILTERS(c).map((g, gi) => {
  const n = g.f.filter(f => isSet(f, F)).length;
  return `<details ${gi === 0 || n ? 'open' : ''}><summary>${g.t}<span class="n" data-g="${gi}">${n || ''}</span></summary><div class="fgrp">${g.h ? `<p class="mute">${g.h}</p>` : ''}${g.f.map(f => { const v = F[f.k], id = 'fl-' + f.k.replace('.', '-');
    return f.flag ? box(id, f.k, '', f.l, v) : f.r ? `<fieldset class="rng"><legend>${f.l}</legend>${['From', 'To'].map((t, i) => `<input id="${id}-${i}" data-fk="${f.k}" data-fi="${i}" type="number" min="0" step="any" inputmode="decimal" placeholder="${t}" aria-label="${f.l}, ${t.toLowerCase()}" value="${esc(v?.[i])}">`).join('')}</fieldset>`
      : `<fieldset class="opts" ${f.on ? `data-on="${f.on}" ${F.kind?.includes(f.on) ? '' : 'hidden'}` : ''}><legend>${f.l}</legend>${f.o.map((o, i) => box(`${id}-${i}`, f.k, o, o, got(f, v).includes(o))).join('')}</fieldset>`; }).join('')}</div></details>`; }).join('')}</div><div class="ffoot"><button type="button" data-act="fclear">Clear</button><button type="button" class="go" data-act="fclose" id="flt-n">Show items</button></div>`;
// Records one change from the drawer.
export const change = (c, F, t) => {
  const { fk: k, fv, fi } = t.dataset;
  if (fi != null) { F[k] = [...(F[k] || ['', ''])]; F[k][fi] = t.value; } else if (!fv) F[k] = t.checked; else F[k] = [...(F[k] || []).filter(x => x !== fv), ...(t.checked ? [fv] : [])];
  FILTERS(c).forEach((g, i) => { const e = document.querySelector(`#flt [data-g="${i}"]`); if (e) e.textContent = g.f.filter(f => isSet(f, F)).length || ''; });
  document.querySelectorAll('#flt [data-on]').forEach(e => { e.hidden = !F.kind?.includes(e.dataset.on); });
};
export const drop = (F, k, v) => { if (v && Array.isArray(F[k])) F[k] = F[k].filter(x => x !== v); else delete F[k]; };
// The button and the removable tags above the results.
export const filterBar = (c, F) => {
  if (c && c !== 'All' && !FILTERED.includes(c)) return '';
  const cat = FILTERED.includes(c) ? c : 'Cues', a = c === cat ? active(c, F) : [], tag = (f, v, t) => `<button class="ftag" data-act="untag" data-k="${f.k}" data-v="${esc(v)}" aria-label="Remove filter: ${esc(t)}">${esc(t)}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>`;
  return `<button class="fopen" data-act="fopen" data-c="${cat}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7h9m6 0h3M3 17h3m6 0h9"/><circle cx="15" cy="7" r="3"/><circle cx="9" cy="17" r="3"/></svg>${c === cat ? 'All filters' : 'Filter cues by specs'}</button>`
    + a.flatMap(f => { const v = F[f.k]; return f.flag ? [tag(f, '', f.l)] : f.r ? [tag(f, '', `${f.l}: ${v[0] && v[1] ? `${v[0]} to ${v[1]}` : v[0] ? `${v[0]} or more` : `${v[1]} or less`}`)] : got(f, v).map(x => tag(f, x, `${f.l}: ${x}`)); }).join('')
    + (a.length > 1 ? '<button class="link" data-act="fclear">Clear all</button>' : '');
};
