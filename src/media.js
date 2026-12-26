import { db, run } from './lib.js';
import { WINDOW } from './rules.js';
import { cleanVideo } from './cleanvideo.js';
const TYPES = { 'image/jpeg': 'jpg', 'video/mp4': 'mp4', 'video/quicktime': 'mov' };

// Redrawing the photo shrinks it and drops hidden data such as where it was taken.
const cleanPhoto = file => new Promise((ok, no) => {
  const u = URL.createObjectURL(file), im = new Image();
  im.onload = () => { const k = Math.min(1, 2000 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas');
    c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height);
    URL.revokeObjectURL(u); c.toBlob(b => b ? ok(b) : no(new Error('That photo could not be read.')), 'image/jpeg', .86); };
  im.onerror = () => { URL.revokeObjectURL(u); no(new Error('That photo could not be opened. Try a JPEG or PNG.')); };
  im.src = u;
});
const videoLength = file => new Promise((ok, no) => {
  setTimeout(() => no(new Error('That video took too long to open. Please try again.')), 20000);
  const u = URL.createObjectURL(file), v = document.createElement('video'); v.preload = 'metadata';
  const done = () => { if (isFinite(v.duration)) { URL.revokeObjectURL(u); ok(v.duration); } };
  v.onloadedmetadata = () => isFinite(v.duration) ? done() : (v.currentTime = 1e9); v.ondurationchange = done;
  v.onerror = () => { URL.revokeObjectURL(u); no(new Error('That video could not be opened here. Try an MP4 file.')); }; v.src = u;
});

export async function addMedia(listing, uid, kind, slot, file) {
  const video = kind === 'video' || kind === 'roll'; let body = file, seconds = null;
  if (video) {
    if (!TYPES[file.type]) throw new Error('Use an MP4 or MOV video.');
    if (file.size > 52428800) throw new Error('That video is over 50 MB. Record it in 1080p or trim it.');
    seconds = await videoLength(file);
    if (seconds > WINDOW.VIDEO_MAX + .5) throw new Error(`That video is ${Math.round(seconds)} seconds. Trim it to ${WINDOW.VIDEO_MAX} seconds or less.`);
    seconds = Math.max(.1, Math.round(seconds * 10) / 10);
    body = new Blob([cleanVideo(await file.arrayBuffer())], { type: file.type });
    // Never save a video that stopped playing after its hidden data was removed.
    const after = await videoLength(body).catch(() => 0); if (Math.abs(after - seconds) > 1) throw new Error('That video could not be prepared. Try trimming it a little in your Photos app, then add it again.');
  } else body = await cleanPhoto(file);
  const path = `${uid}/${listing.id}/${crypto.randomUUID()}.${TYPES[body.type]}`;
  await run(db.storage.from('listing-media').upload(path, body, { contentType: body.type, cacheControl: '31536000' }));
  try {
    const old = listing.m[kind][slot]; if (old) await removeMedia(old);
    return await run(db.from('listing_media').insert({ listing_id: listing.id, kind, slot, path, seconds }).select().single());
  } catch (e) { await db.storage.from('listing-media').remove([path]); throw e; }
}
// A vendor's photo for the Meet our vendors page.
export async function addPhoto(uid, file) {
  const path = `${uid}/vendor/${crypto.randomUUID()}.jpg`;
  await run(db.storage.from('listing-media').upload(path, await cleanPhoto(file), { contentType: 'image/jpeg', cacheControl: '31536000' })); return path;
}
export const dropPhoto = path => db.storage.from('listing-media').remove([path]);
export async function removeMedia(m) {
  await run(db.from('listing_media').delete().eq('id', m.id));
  await db.storage.from('listing-media').remove([m.path]);
}
