// Twitch EventSub: verify webhook signatures, obtain an app token, and create
// stream.online subscriptions. Docs: https://dev.twitch.tv/docs/eventsub
import crypto from 'node:crypto';
import { config } from './config.js';

const HMAC_PREFIX = 'sha256=';

// Build the signed message Twitch expects: id + timestamp + raw body.
export function verifyTwitchSignature(req, rawBody) {
  const id = req.header('Twitch-Eventsub-Message-Id');
  const ts = req.header('Twitch-Eventsub-Message-Timestamp');
  const sig = req.header('Twitch-Eventsub-Message-Signature') || '';
  if (!id || !ts || !sig) return false;
  const hmac = crypto
    .createHmac('sha256', config.twitch.eventSubSecret)
    .update(id + ts + rawBody)
    .digest('hex');
  const expected = HMAC_PREFIX + hmac;
  const a = Buffer.from(expected);
  const b = Buffer.from(sig);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

let appToken = { value: null, expiresAt: 0 };

export async function getAppToken() {
  if (appToken.value && Date.now() < appToken.expiresAt - 60_000) return appToken.value;
  const body = new URLSearchParams({
    client_id: config.twitch.clientId,
    client_secret: config.twitch.clientSecret,
    grant_type: 'client_credentials',
  });
  const res = await fetch('https://id.twitch.tv/oauth2/token', { method: 'POST', body });
  const json = await res.json();
  if (!res.ok) throw new Error('Twitch token error: ' + JSON.stringify(json));
  appToken = { value: json.access_token, expiresAt: Date.now() + json.expires_in * 1000 };
  return appToken.value;
}

async function helix(pathName, method, body) {
  const token = await getAppToken();
  const res = await fetch(`https://api.twitch.tv/helix/${pathName}`, {
    method,
    headers: {
      'Client-Id': config.twitch.clientId,
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Twitch ${pathName} ${res.status}: ${JSON.stringify(json)}`);
  return json;
}

// Resolve a login name (e.g. "ibai") to a numeric user id.
export async function getUserId(login) {
  const json = await helix(`users?login=${encodeURIComponent(login)}`, 'GET');
  const u = json.data?.[0];
  if (!u) throw new Error(`Twitch user not found: ${login}`);
  return { id: u.id, login: u.login, displayName: u.display_name, avatar: u.profile_image_url };
}

// Subscribe to stream.online for a broadcaster, pointing at our webhook.
export async function subscribeStreamOnline(broadcasterUserId, callbackUrl) {
  return helix('eventsub/subscriptions', 'POST', {
    type: 'stream.online',
    version: '1',
    condition: { broadcaster_user_id: String(broadcasterUserId) },
    transport: { method: 'webhook', callback: callbackUrl, secret: config.twitch.eventSubSecret },
  });
}

export async function listSubscriptions() {
  return helix('eventsub/subscriptions', 'GET');
}
