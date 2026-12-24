// Removes location and other hidden data from MP4 and MOV files without re-encoding them.
// These files are nested boxes. Anything that is not needed to play picture and sound is blanked
// where it sits, so nothing else in the file moves.
// Phones often save video in pieces: each "moof" is the index for the picture and sound data after it.
const TOP = ['ftyp', 'styp', 'moov', 'mdat', 'wide', 'sidx', 'moof', 'mfra'], MOOV = ['mvhd', 'trak', 'iods', 'mvex'], TRAF = ['tfhd', 'tfdt', 'trun', 'sdtp', 'sbgp', 'sgpd', 'subs'], TRAK = ['tkhd', 'edts', 'mdia', 'tapt'];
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

  // The same for video saved in pieces. Keeps picture and sound, and blanks the data of every other track.
  const cleanPiece = (moof, keep, sizes) => {
    let end = moof.at; // where the next track's data starts when the file does not say
    for (const t of inside(moof)) {
      if (t.type === 'mfhd') continue;
      if (t.type !== 'traf') { blank(t); continue; }
      const parts = inside(t), h = one(parts, 'tfhd'), id = v.getUint32(h.body + 4), fl = v.getUint32(h.body) & 0xffffff;
      let o = h.body + 8, base = fl & 0x20000 ? moof.at : end, size = sizes.get(id);
      if (fl & 1) { base = Number(v.getBigUint64(o)); o += 8; }
      if (fl & 2) o += 4; if (fl & 8) o += 4; if (fl & 16) size = v.getUint32(o);
      let p = base;
      for (const r of parts.filter(b => b.type === 'trun')) {
        const rf = v.getUint32(r.body) & 0xffffff, n = v.getUint32(r.body + 4); let q = r.body + 8, total = 0;
        if (rf & 1) { p = base + v.getInt32(q); q += 4; } if (rf & 4) q += 4;
        const step = [0x100, 0x200, 0x400, 0x800].filter(b => rf & b).length * 4;
        if (rf & 0x200) for (let i = 0; i < n; i++) total += v.getUint32(q + i * step + (rf & 0x100 ? 4 : 0)); else { if (size === undefined) throw bad(); total = n * size; }
        if (p < 0 || p + total > u.length) throw bad();
        if (!keep.has(id)) u.fill(0, p, p + total); p += total;
      }
      end = p; if (!keep.has(id)) blank(t); else for (const x of parts) if (!TRAF.includes(x.type)) blank(x);
    }
  };

  try {
    const top = boxes(0, u.length, true), moov = one(top, 'moov');
    if (!moov || !one(top, 'mdat')) throw bad();
    let video = 0; const keep = new Set(), sizes = new Map();
    for (const b of inside(moov)) {
      if (!MOOV.includes(b.type)) { blank(b); continue; }
      if (b.type !== 'trak') continue;
      const parts = inside(b), mdia = one(parts, 'mdia'); if (!mdia) throw bad();
      const m = inside(mdia), kind = name(one(m, 'hdlr').body + 8);
      if (kind === 'vide' || kind === 'soun') { if (kind === 'vide') video++; const h = one(parts, 'tkhd'); keep.add(v.getUint32(h.body + (u[h.body] ? 20 : 12))); for (const x of parts) if (!TRAK.includes(x.type)) blank(x); }
      else { blankSamples(one(inside(one(m, 'minf')), 'stbl')); blank(b); }
    }
    if (!video) throw bad();
    for (const b of inside(moov)) if (b.type === 'mvex') for (const x of inside(b)) {
      if (x.type === 'trex') { const id = v.getUint32(x.body + 4); sizes.set(id, v.getUint32(x.body + 16)); if (!keep.has(id)) blank(x); } else if (x.type !== 'mehd') blank(x);
    }
    for (const b of top) if (b.type === 'moof') cleanPiece(b, keep, sizes);
    for (const b of top) if (!TOP.includes(b.type)) blank(b);
    return top.tail ? u.subarray(0, top.tail) : u;
  } catch { throw bad(); } // never upload a file that could not be checked
}
