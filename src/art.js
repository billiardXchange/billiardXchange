// The X from the logo, used large on the home page, and three small icons.
export const HERO = `<svg class="art" viewBox="973 262 212 212" aria-hidden="true"><path fill="#001eff" d="M978 261.5h63.5l32 49-36 52.500zM1114 261.5h70l-142.500 213h-70.500zM1115 376l66.500 99h-68l-32.500-48z"/></svg>`;

const icon = d => `<svg class="ic" viewBox="0 0 48 48" aria-hidden="true">${d}</svg>`;
export const ICONS = {
  flaw: icon('<circle cx="21" cy="21" r="14"/><path d="M31 31l12 12M15 25l5-6 3 4 5-7"/>'),
  hold: icon('<path d="M6 10h36v32H6zM6 19h36M15 4v10m18-10v10"/><path d="M17 30l5 5 9-10"/>'),
  check: icon('<path d="M24 4l20 20-20 20L4 24z"/><path d="M16 24l6 6 11-12"/>')
};
