// Removes location and other hidden data from MP4 and MOV files without re-encoding them.
// These files are nested boxes. Anything that is not needed to play picture and sound is blanked
// where it sits, so nothing else in the file moves.
const TOP = ['ftyp', 'moov', 'mdat', 'wide'], MOOV = ['mvhd', 'trak', 'iods'], TRAK = ['tkhd', 'edts', 'mdia', 'tapt'];
const bad = () => new Error('That video could not be read. Try exporting it as an MP4 file.');

export function cleanVideo(buffer) {
  const u = new Uint8Array(buffer), v = new DataView(buffer);
  const name = i => String.fromCharCode(u[i], u[i + 1], u[i + 2], u[i + 3]);
  const boxes = (from, to, loose) => {
    const a = [];
    for (let i = from; i < to;) {
      if (i + 8 > to) { if (loose || v.byteLength - i < 8 || to - i === 4) { a.tail = i; break; } throw bad(); }
      let size = v.getUint32(i), head = 8;
      if (size === 1) { if (i + 16 > to) throw bad(); size = Number(v.getBigUint64(i + 8)); head = 16; } else if (size === 0) size = to - i;
      if (size < head || i + size > to) { if (loose && a.some(b => b.type === 'moov') && a.some(b => b.type === 'mdat')) { a.tail = i; break; } throw bad(); }
      a.push({ type: name(i + 4), at: i, body: i + head, end: i + size }); i += size;
    }
    return a;
  };
  const blank = b => { u.set([0x66, 0x72, 0x65, 0x65], b.at + 4); u.fill(0, b.body, b.end); }; // "free"
  const one = (list, type) => list.find(b => b.type === type), inside = b => boxes(b.body, b.end);

  // Phones can store GPS as its own track. Blank every sample it points to, then the track itself.
  const blankSamples = stbl => {
    const t = inside(stbl), sz = one(t, 'stsz'), sc = one(t, 'stsc'), co = one(t, 'stco') || one(t, 'co64');
    if (!sz || !sc || !co) throw bad();
    const fixed = v.getUint32(sz.body + 4), count = v.getUint32(sz.body + 8), chunks = v.getUint32(co.body + 4), runs = v.getUint32(sc.body + 4), wide = co.type === 'co64';
    let sample = 0, run = 0;
    for (let c = 1; c <= chunks && sample < count; c++) {
      while (run + 1 < runs && v.getUint32(sc.body + 8 + (run + 1) * 12) <= c) run++;
      let p = wide ? Number(v.getBigUint64(co.body + 8 + (c - 1) * 8)) : v.getUint32(co.body + 8 + (c - 1) * 4);
      for (let n = v.getUint32(sc.body + 8 + run * 12 + 4); n > 0 && sample < count; n--, sample++) {
        const len = fixed || v.getUint32(sz.body + 12 + sample * 4); if (p + len > u.length) throw bad(); u.fill(0, p, p + len); p += len;
      }
    }
    if (sample < count) throw bad();
  };

  try {
    const top = boxes(0, u.length, true), moov = one(top, 'moov');
    if (!moov || !one(top, 'mdat')) throw bad();
    let video = 0;
    for (const b of inside(moov)) {
      if (!MOOV.includes(b.type)) { blank(b); continue; }
      if (b.type !== 'trak') continue;
      const parts = inside(b), mdia = one(parts, 'mdia'); if (!mdia) throw bad();
      const m = inside(mdia), kind = name(one(m, 'hdlr').body + 8);
      if (kind === 'vide' || kind === 'soun') { if (kind === 'vide') video++; for (const x of parts) if (!TRAK.includes(x.type)) blank(x); }
      else { blankSamples(one(inside(one(m, 'minf')), 'stbl')); blank(b); }
    }
    if (!video) throw bad();
    for (const b of top) if (!TOP.includes(b.type)) blank(b);
    return top.tail ? u.subarray(0, top.tail) : u;
  } catch { throw bad(); } // never upload a file that could not be checked
}
