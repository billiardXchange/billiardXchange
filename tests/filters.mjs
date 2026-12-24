// Checks every cue filter, then checks that the database and the JavaScript give the same answer on random cues. Called by supabase/tests/run.sh.
import { execFileSync } from 'node:child_process'; import { FILTERS, spec, fits } from '../src/filters.js'; import { PICK, groups } from '../src/rules.js';
const cue = { n: '2', jp: 'Yes', 'b.wt': '15.2', 'b.len': '29', 'b.str': 'No', 'b.jl': 'Yes', 'b.scr': 'No', 'b.dent': 'Yes', w1: 'Gaboon Ebony', w2: 'Curly maple', ven: 'black, green', ht: 'Wrap', hm: 'Irish linen', inl: 'Snakewood', jm: 'Phenolic', pin: '3/8-10 modified', pm: 'Brass',
  's0.mat': 'Maple cored', 's1.mat': 'Kielwood', 's0.wt': '4', 's0.len': '29', 's0.dia': '12.75', 's0.tip': 'Moori Medium', 's0.fer': 'Aegis', 's0.str': 'Yes', 's0.scr': 'No', 's0.dent': 'No', 's1.wt': '3.8', 's1.len': '30', 's1.dia': '11.8', 's1.tip': 'House tip', 's1.fer': 'None', 's1.str': 'No', 's1.jl': 'No', 's1.tl': 'Yes', 's1.scr': 'Yes', 's1.dent': 'No' };
// [filter, a value that should match the cue above, a value that should not]
const T = [['maker', ['Joss', 'Predator'], ['McDermott', 'Other']], ['tw', ['18.1-19', '19.1-20'], ['17-18', 'Over 20']], ['b.wt', ['15.2', ''], ['', '15.1']], ['b.len', ['29', '29'], ['30', '']], ['b.str', ['Just joint lift'], ['Rolls straight', 'More than lift']], ['b.scr', true, null], ['b.dent', null, true],
  ['w', ['Ebony'], ['Walnut', 'Other', 'Birdseye maple'].slice(0, 1)], ['ven', ['Green'], ['None', 'Other']], ['ht', ['Wrap'], ['Wood']], ['wrap', ['Irish linen'], ['Cork', 'Other']], ['hw', null, ['Ebony', 'Other']], ['inl', ['Other'], ['None', 'Silver']], ['jm', ['Phenolic'], ['Brass']], ['pin', ['3/8-10'], ['3/8-11', 'Other']], ['pm', ['Brass'], ['G10']],
  ['s.mat', ['Kielwood'], ['Carbon fiber', 'Other']], ['s.dia', ['Under 12', '13 and up'], ['12-12.4']], ['s.tip', ['Other'], ['Triangle']], ['s.fer', ['None'], ['Juma']], ['s.wt', ['4-4.4'], ['Under 3.5', '4.5 and up']], ['s.len', ['30 and up'], ['Under 29', '29.5-29.9']], ['s.str', ['Just tip lift'], ['More than lift']], ['s.scr', true, null], ['s.dent', true, null]];
let bad = 0; const ok = (n, c) => { if (!c) { bad++; console.log('FAIL', n); } };
const every = [...new Map(['Cues', 'Shafts'].flatMap(c => FILTERS(c).flatMap(g => g.f)).map(f => [f.k, f])).values()], all = every.map(f => f.k), both = G => ({ ...spec('Shafts', G), ...spec('Cues', G) });
ok('cues have no shaft filters', !FILTERS('Cues').some(g => g.f.some(f => f.k.startsWith('s.')))); ok('every filter is tested', all.sort().join() === T.map(t => t[0]).sort().join());
const cases = []; const add = (n, F, want, q = cue, m = 'Predator') => cases.push({ n, m, q, s: both(F), want });
for (const [k, yes, no] of T) { if (yes) add(k + ' yes', { [k]: yes }, true); if (no) add(k + ' no', { [k]: no }, false); }
add('one shaft has to match everything', { 's.dia': ['Under 12'], 's.fer': ['Aegis'] }, false); add('butt only has no shaft', { 's.dia': ['Under 12', '12-12.4', '12.5-12.9', '13 and up'] }, false, { ...cue, n: '0' }); add('nothing picked', { w: [], tw: [], maker: [] }, true);
for (const [k, x, b] of [['dia', '11.94', 'Under 12'], ['dia', '11.95', '12-12.4'], ['dia', '12.45', '12.5-12.9'], ['dia', '12.75', '12.5-12.9'], ['dia', '13', '13 and up'], ['wt', '3.44', 'Under 3.5'], ['wt', '3.95', '4-4.4'], ['wt', '4.5', '4.5 and up'], ['len', '29', '29-29.4'], ['len', '29.4375', '29-29.4'], ['len', '29.5', '29.5-29.9'], ['len', '30', '30 and up']])
  for (const o of every.find(f => f.k === 's.' + k).o) add(`${k} ${x} is in ${o}`, { ['s.' + k]: [o] }, o === b, { ...cue, n: '1', ['s0.' + k]: x });
add('accents', { maker: ['Schon'] }, true, cue, 'Schön Cues'); add('other maker', { maker: ['Other'] }, true, cue, 'Joe Smith');
for (const [wt, b] of [['12.9', ''], ['12.94', ''], ['12.95', '17-18'], ['14', '17-18'], ['14.04', '17-18'], ['14.05', '18.1-19'], ['15', '18.1-19'], ['15.1', '19.1-20'], ['16', '19.1-20'], ['16.1', 'Over 20'], ['18', 'Over 20']]) for (const x of ['17-18', '18.1-19', '19.1-20', 'Over 20']) add(`${wt} + 4 oz is in ${x}`, { tw: [x] }, x === b, { ...cue, n: '1', 'b.wt': wt });
// every required question has a filter
const F = { b: 'b.', s0: 's.' }, map = { w1: 'w', w2: 'w', hm: 'wrap' }, asked = groups('Cues', { n: '1', ht: 'Wrap' }).flatMap(g => g.f).map(f => f.k).filter(k => !['noiv', 'n', 'jp'].includes(k));
for (const k of asked) ok('has a filter: ' + k, all.includes(map[k] || k.replace(/^s0\./, 's.')));
const R = a => a[Math.floor(Math.random() * a.length)], some = a => a.filter(() => Math.random() < .3), yn = () => R(['Yes', 'No']), num = (a, b) => (a + Math.random() * (b - a)).toFixed(R([0, 1, 2]));
const word = a => R([...a, R(a) + ' and ' + R(a), 'Unknown', R(a).toUpperCase() + '!']);
for (let i = 0; i < 1500; i++) {
  const q = { n: R(['0', '1', '2', '3']), jp: yn(), w1: word(PICK.wood), ven: R(['', 'Red, blue', 'none', 'Purple']), ht: R(['Wood', 'Wrap']), inl: word(PICK.inlay), jm: word(PICK.joint), pin: word(PICK.pin), pm: word(PICK.pinM) }; if (Math.random() < .4) q.w2 = word(PICK.wood); q.hm = word(q.ht === 'Wood' ? PICK.wood : PICK.wrap);
  for (const p of ['b.', 's0.', 's1.', 's2.']) Object.assign(q, { [p + 'wt']: p === 'b.' ? num(13, 17) : num(3, 5), [p + 'len']: num(28, 31), [p + 'str']: yn(), [p + 'jl']: yn(), [p + 'tl']: yn(), [p + 'scr']: yn(), [p + 'dent']: yn() }, p === 'b.' ? {} : { [p + 'mat']: word(PICK.shaft), [p + 'dia']: num(11, 13), [p + 'tip']: word(PICK.tip), [p + 'fer']: word(PICK.fer) });
  const G = {}; for (const f of every) if (Math.random() < .12) G[f.k] = f.flag ? true : f.o ? some(f.o) : R([['', num(3, 31)], [num(3, 16), ''], [num(3, 13), num(12, 31)]]);
  const m = word(PICK.maker); add('random ' + i, G, fits(m, q, both(G)), q, m);
}
const hit = cases.filter(c => c.n[0] === 'r' && c.n.startsWith('random') && c.want).length; ok('random cues include matches and misses', hit > 150 && hit < 1350);
for (const c of cases) ok(c.n + ' (JavaScript)', fits(c.m, c.q, c.s) === c.want);
const lit = s => `'${s.replaceAll("'", "''")}'`, out = execFileSync('psql', ['-h', process.argv[2], '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-qAt'], { input: `set role anon; select cue_fits(x->>'m', x->'q', x->'s') from jsonb_array_elements(${lit(JSON.stringify(cases))}::jsonb) with ordinality t(x,i) order by i;` }).toString().trim().split('\n');
cases.forEach((c, i) => ok(c.n + ' (database) ' + JSON.stringify(c.s), out[i] === (c.want ? 't' : 'f')));
console.log(bad ? `${bad} FILTER CHECKS FAILED` : `ALL ${cases.length} FILTER CHECKS PASS, ${all.length} filters`); process.exit(bad ? 1 : 0);
