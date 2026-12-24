// Checks that hidden data is gone and that every frame and sound is unchanged. Needs ffmpeg.
import { execFileSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { cleanVideo } from '../src/cleanvideo.js';
const d = fs.mkdtempSync(path.join(os.tmpdir(), 'cv-')), f = x => path.join(d, x), ff = (...a) => execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...a]).toString();
fs.writeFileSync(f('g.srt'), '1\n00:00:00,000 --> 00:00:01,000\nGPS +40.7128 A\n\n2\n00:00:01,000 --> 00:00:02,000\nGPS +40.7128 B\n');
const src = ['-f', 'lavfi', '-i', 'testsrc=s=160x90:d=2:r=10', '-f', 'lavfi', '-i', 'sine=d=2'], meta = ['-metadata', 'location=+40.7128-074.0060/', '-metadata', 'com.apple.quicktime.location.ISO6709=+40.7128-074.0060/', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest'];
ff(...src, ...meta, f('plain.mp4')); ff(...src, ...meta, f('udta.mov')); ff(...src, ...meta, '-movflags', 'use_metadata_tags+faststart', f('keys.mov')); ff(...src, '-i', f('g.srt'), '-map', '0', '-map', '1', '-map', '2', '-c:s', 'mov_text', ...meta, f('track.mp4'));
fs.writeFileSync(f('tail.mp4'), Buffer.concat([fs.readFileSync(f('plain.mp4')), Buffer.from('SEFT GPS +40.7128 trailing junk')]));
for (const [n, fl] of [['pieces.mp4', 'frag_keyframe+empty_moov+default_base_moof'], ['pieces-old.mp4', 'frag_keyframe+empty_moov+omit_tfhd_offset'], ['pieces-abs.mp4', 'frag_keyframe+empty_moov'], ['pieces-idx.mp4', 'frag_keyframe+empty_moov+default_base_moof+dash+global_sidx'], ['pieces-moov.mov', 'frag_keyframe']]) ff(...src, '-i', f('g.srt'), '-map', '0', '-map', '1', '-map', '2', '-c:s', 'mov_text', ...meta, '-g', '5', '-movflags', fl, f(n));
const md5 = x => ff('-i', x, '-map', '0:v', '-map', '0:a', '-f', 'md5', '-');
const ab = b => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); let fail = 0;
const ok = (n, c) => { console.log(c ? 'ok  ' : 'FAIL', n); if (!c) fail = 1; };
for (const n of ['plain.mp4', 'udta.mov', 'keys.mov', 'track.mp4', 'tail.mp4', 'pieces.mp4', 'pieces-old.mp4', 'pieces-abs.mp4', 'pieces-idx.mp4', 'pieces-moov.mov']) {
  const a = fs.readFileSync(f(n)), had = a.includes('+40.7128') || a.includes('loci'), b = Buffer.from(cleanVideo(ab(a))); fs.writeFileSync(f('out-' + n), b);
  const tags = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format_tags:stream=codec_type', '-of', 'json', f('out-' + n)]).toString(), j = JSON.parse(tags);
  ok(`${n}: location removed`, had && !b.includes('+40.7128') && !b.includes('loci') && !/location/i.test(tags)); ok(`${n}: only picture and sound left`, j.streams.map(s => s.codec_type).sort().join() === 'audio,video'); ok(`${n}: plays the same`, md5(f(n)) === md5(f('out-' + n)));
}
for (const [n, b] of [['not a video', Buffer.from('hello there, not a video')], ['cut off', fs.readFileSync(f('keys.mov')).subarray(0, 900)]]) { let t = 0; try { cleanVideo(ab(b)); } catch { t = 1; } ok(`${n}: refused`, t); }
fs.rmSync(d, { recursive: true }); process.exit(fail);
