// Drawings used on the home page: two cues crossed like the X in the logo, and four small icons.
// Each cue is drawn lying flat, tip to the right, then turned. y runs across the cue.
const half = x => 40 - x * .0172; // the cue narrows toward the tip
const band = (a, b, fill) => `<path d="M${a} ${-half(a)}L${b} ${-half(b)}V${half(b)}L${a} ${half(a)}z" fill="${fill}"/>`;
const point = (x, len, side, c) => c.map((f, i) => { const y = side * (half(x) - i * 5), tip = side * (6 - i); return `<path d="M${x} ${y}L${x + len - i * 34} ${tip}L${x} ${side < 0 ? tip - 6 + i * 2 : tip + 6 - i * 2}z" fill="${f}"/>`; }).join('');
const cue = (id, c) => `<g>${band(0, 26, '#17171a')}${band(26, 34, c.ring)}${band(34, 210, c.sleeve)}${[60, 100, 140, 180].map(x => `<path d="M${x} -13l11 13-11 13-11-13z" fill="${c.inlay}"/>`).join('')}${band(210, 216, c.ring)}${band(216, 222, c.accent)}${band(222, 228, c.ring)}
${band(228, 560, `url(#${id}w)`)}${band(560, 566, c.ring)}${band(566, 572, c.accent)}${band(572, 578, c.ring)}
${band(578, 960, c.wood)}${c.grain ? [-22, -9, 7, 19].map((y, i) => `<path d="M${590 + i * 21} ${y}q90 ${i % 2 ? 7 : -6} 180 0t185 0" fill="none" stroke="${c.grain}" stroke-width="1.6"/>`).join('') : ''}${point(578, 330, -1, c.points)}${point(578, 330, 1, c.points)}${point(578, 250, .12, c.points)}
${band(960, 966, c.accent)}${band(966, 1004, `url(#${id}s)`)}${band(1004, 1010, c.accent)}${band(1010, 1900, '#ecd2a2')}${[-12, 1, 11].map((y, i) => `<path d="M${1030 + i * 60} ${y}q200 ${i - 1} 700 0" fill="none" stroke="#c9a468" stroke-width="1.200" opacity=".7"/>`).join('')}
${band(0, 1900, `url(#shade)`)}</g>`;
const wrap = (id, a, b) => `<pattern id="${id}w" width="7" height="7" patternUnits="userSpaceOnUse"><path d="M0 0h7v7H0z" fill="${a}"/><path d="M1 0v7M4.500 0v7" stroke="${b}" stroke-width="1.300"/></pattern><linearGradient id="${id}s" x2="0" y2="1"><stop stop-color="#8d9299"/><stop offset=".3" stop-color="#fff"/><stop offset=".55" stop-color="#a9adb4"/><stop offset="1" stop-color="#55585e"/></linearGradient>`;
export const HERO = `<svg class="art" viewBox="0 0 700 620" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs>${wrap('a', '#1b1b1e', '#34343a')}${wrap('b', '#e9e7e1', '#b9b6ae')}
<linearGradient id="shade" x2="0" y2="1"><stop stop-color="#000" stop-opacity=".5"/><stop offset=".2" stop-color="#fff" stop-opacity=".1"/><stop offset=".32" stop-color="#fff" stop-opacity=".5"/><stop offset=".44" stop-color="#fff" stop-opacity=".04"/><stop offset=".7" stop-color="#000" stop-opacity=".16"/><stop offset="1" stop-color="#000" stop-opacity=".66"/></linearGradient>
<linearGradient id="felt" x2="1" y2="1"><stop stop-color="#1c38ff"/><stop offset="1" stop-color="#0014c4"/></linearGradient></defs>
<path d="M420 -400H2400V1100H-585z" fill="url(#felt)"/>
<g transform="translate(24 40)" opacity=".34"><path transform="translate(385 310) rotate(56.200) translate(-760 -46)" d="M0 0L1900 33V59L0 92z" fill="#000a66"/></g>
<g transform="translate(385 310) rotate(56.200) translate(-760 0)">${cue('b', { ring: '#f4f4f2', sleeve: '#141416', inlay: '#f4f4f2', accent: '#8b9099', wood: '#1a1412', grain: '#3a2a22', points: ['#f4f4f2', '#2a45ff', '#d9b98a'] })}</g>
<path transform="translate(409 350) rotate(-56.200) translate(-760 0)" d="M0 -46L1900 -13V13L0 46z" fill="#00063f" opacity=".42"/>
<g transform="translate(385 310) rotate(-56.200) translate(-760 0)">${cue('a', { ring: '#f4f4f2', sleeve: '#d7a765', inlay: '#141416', accent: '#0a0a0b', wood: '#dcae6c', grain: '#b98a48', points: ['#0a0a0b', '#f4f4f2', '#001eff'] })}</g></svg>`;

const icon = d => `<svg class="ic" viewBox="0 0 48 48" aria-hidden="true">${d}</svg>`;
export const ICONS = {
  measure: icon('<path d="M4 30h40v12H4zM11 30v5m7-5v7m7-7v5m7-5v7m7-7v5M8 18h32M8 18l6-5m-6 5l6 5m26-5l-6-5m6 5l-6 5"/>'),
  flaw: icon('<circle cx="21" cy="21" r="14"/><path d="M31 31l12 12M15 25l5-6 3 4 5-7"/>'),
  roll: icon('<path d="M4 38h40M8 6h32v23H8z"/><path d="M20 12v11l9-5.500z"/>'),
  check: icon('<path d="M24 4l20 20-20 20L4 24z"/><path d="M16 24l6 6 11-12"/>')
};
