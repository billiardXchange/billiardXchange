// The X from the logo, used large on the home page, and four small icons.
export const HERO = `<svg class="art" viewBox="973 262 212 212" aria-hidden="true"><path fill="#001eff" d="M978 261.5h63.5l32 49-36 52.500zM1114 261.5h70l-142.500 213h-70.500zM1115 376l66.500 99h-68l-32.500-48z"/></svg>`;

const icon = d => `<svg class="ic" viewBox="0 0 48 48" aria-hidden="true">${d}</svg>`;
export const ICONS = {
  measure: icon('<path d="M4 30h40v12H4zM11 30v5m7-5v7m7-7v5m7-5v7m7-7v5M8 18h32M8 18l6-5m-6 5l6 5m26-5l-6-5m6 5l-6 5"/>'),
  flaw: icon('<circle cx="21" cy="21" r="14"/><path d="M31 31l12 12M15 25l5-6 3 4 5-7"/>'),
  roll: icon('<path d="M4 38h40M8 6h32v23H8z"/><path d="M20 12v11l9-5.500z"/>'),
  check: icon('<path d="M24 4l20 20-20 20L4 24z"/><path d="M16 24l6 6 11-12"/>')
};
