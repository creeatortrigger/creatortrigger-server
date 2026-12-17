// Tiny in-memory stores: generated story images (served back to Instagram) and
// an event-dedupe set so the same live/upload isn't announced twice.
import crypto from 'node:crypto';

const images = new Map(); // id -> { buf, contentType, createdAt }
const IMAGE_TTL_MS = 30 * 60 * 1000; // keep each story image reachable for 30 min

export function putImage(buf, contentType = 'image/jpeg') {
  const id = crypto.randomBytes(12).toString('hex');
  images.set(id, { buf, contentType, createdAt: Date.now() });
  return id;
}

export function getImage(id) {
  const item = images.get(id);
  if (!item) return null;
  if (Date.now() - item.createdAt > IMAGE_TTL_MS) { images.delete(id); return null; }
  return item;
}

setInterval(() => {
  const now = Date.now();
  for (const [id, item] of images) if (now - item.createdAt > IMAGE_TTL_MS) images.delete(id);
}, 5 * 60 * 1000).unref?.();

// --- dedupe ---
const seen = new Map(); // key -> timestamp
const SEEN_TTL_MS = 12 * 60 * 60 * 1000; // 12h window

export function alreadyHandled(key) {
  const t = seen.get(key);
  if (t && Date.now() - t < SEEN_TTL_MS) return true;
  seen.set(key, Date.now());
  return false;
}
