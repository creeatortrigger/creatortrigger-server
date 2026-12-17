// YouTube push notifications via WebSub (PubSubHubbub).
// Subscribe to a channel's upload feed; the hub then POSTs an Atom entry on each
// new/updated video. Docs: https://developers.google.com/youtube/v3/guides/push_notifications
import { config } from './config.js';

const topicFor = (channelId) =>
  `https://www.youtube.com/xml/feeds/videos.xml?channel_id=${channelId}`;

// Ask the hub to (un)subscribe. mode = 'subscribe' | 'unsubscribe'.
export async function subscribeChannel(channelId, callbackUrl, mode = 'subscribe') {
  const body = new URLSearchParams({
    'hub.mode': mode,
    'hub.topic': topicFor(channelId),
    'hub.callback': callbackUrl,
    'hub.verify': 'async',
    'hub.lease_seconds': '432000', // ~5 days; re-subscribe before expiry
  });
  if (config.youtube.verifyToken) body.set('hub.verify_token', config.youtube.verifyToken);
  const res = await fetch(config.youtube.hub, { method: 'POST', body });
  if (res.status !== 202 && res.status !== 204) {
    throw new Error(`WebSub ${mode} failed: ${res.status} ${await res.text().catch(() => '')}`);
  }
  return true;
}

// Parse the fields we need out of the Atom notification body.
export function parseNotification(xml) {
  const pick = (re) => (xml.match(re) || [])[1] || null;
  const videoId = pick(/<yt:videoId>([^<]+)<\/yt:videoId>/);
  const channelId = pick(/<yt:channelId>([^<]+)<\/yt:channelId>/);
  const title = pick(/<title>([^<]+)<\/title>/);
  const author = pick(/<author>\s*<name>([^<]+)<\/name>/);
  const published = pick(/<published>([^<]+)<\/published>/);
  const updated = pick(/<updated>([^<]+)<\/updated>/);
  return { videoId, channelId, title, author, published, updated };
}

// Heuristic: a brand-new upload has published ~= updated (within minutes).
// Edits to old videos re-fire the feed with an old published date — skip those.
export function isFreshUpload(entry, maxAgeMs = 60 * 60 * 1000) {
  if (!entry.published) return false;
  const pub = Date.parse(entry.published);
  if (Number.isNaN(pub)) return false;
  return Date.now() - pub < maxAgeMs;
}
