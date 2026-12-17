// CreatorTrigger server — phase 1.
// Watches Twitch (EventSub) and YouTube (WebSub); on a live/upload it renders a
// branded story and publishes it to Instagram. Also hosts the story images and a
// protected manual trigger used for testing and the review demo.
import express from 'express';
import { config } from './config.js';
import { getImage } from './store.js';
import { alreadyHandled } from './store.js';
import { announce } from './announce.js';
import { verifyTwitchSignature, getUserId, subscribeStreamOnline, listSubscriptions } from './twitch.js';
import { parseNotification, isFreshUpload, subscribeChannel } from './youtube.js';
import { whoami } from './instagram.js';

const app = express();
app.set('x-powered-by', false);

// ---------- health ----------
app.get('/', (_req, res) => res.type('text').send('CreatorTrigger server OK'));
app.get('/healthz', async (_req, res) => {
  const out = { ok: true, publicBaseUrl: config.publicBaseUrl || null };
  try { out.instagram = await whoami(); } catch (e) { out.instagram = { error: e.message }; }
  res.json(out);
});

// ---------- hosted story images (Instagram fetches these) ----------
app.get('/story/:id.jpg', (req, res) => {
  const item = getImage(req.params.id);
  if (!item) return res.status(404).type('text').send('not found or expired');
  res.set('Content-Type', item.contentType);
  res.set('Cache-Control', 'public, max-age=1800');
  res.send(item.buf);
});

// ---------- Twitch EventSub ----------
// Needs the raw body for HMAC verification.
app.post('/webhooks/twitch', express.raw({ type: 'application/json' }), async (req, res) => {
  const raw = req.body instanceof Buffer ? req.body.toString('utf8') : '';
  if (!verifyTwitchSignature(req, raw)) return res.status(403).send('bad signature');

  const type = req.header('Twitch-Eventsub-Message-Type');
  let payload = {};
  try { payload = JSON.parse(raw); } catch { return res.status(400).send('bad json'); }

  if (type === 'webhook_callback_verification') {
    return res.status(200).type('text/plain').send(payload.challenge);
  }
  if (type === 'revocation') {
    console.warn('[twitch] subscription revoked:', payload.subscription?.status);
    return res.status(204).end();
  }
  if (type === 'notification') {
    // Ack immediately (Twitch requires a fast 2xx), then process.
    res.status(204).end();
    const msgId = req.header('Twitch-Eventsub-Message-Id');
    if (alreadyHandled(`twitch:${msgId}`)) return;
    const ev = payload.event || {};
    const login = ev.broadcaster_user_login;
    const name = ev.broadcaster_user_name || login;
    try {
      let avatarUrl = null;
      try { avatarUrl = (await getUserId(login)).avatar; } catch {}
      const r = await announce({ creator: name, platform: 'twitch', kind: 'live', avatarUrl });
      console.log('[twitch] announced live', name, '->', r.mediaId);
    } catch (e) {
      console.error('[twitch] announce failed:', e.message);
    }
    return;
  }
  return res.status(204).end();
});

// ---------- YouTube WebSub ----------
// Hub verification handshake (GET with hub.challenge).
app.get('/webhooks/youtube', (req, res) => {
  const challenge = req.query['hub.challenge'];
  const token = req.query['hub.verify_token'];
  if (config.youtube.verifyToken && token !== config.youtube.verifyToken) {
    return res.status(403).send('bad verify token');
  }
  if (challenge) return res.status(200).type('text').send(String(challenge));
  res.status(400).send('missing challenge');
});

// New-video notifications (Atom XML).
app.post('/webhooks/youtube', express.text({ type: ['application/atom+xml', 'text/xml', 'application/xml', '*/*'] }), async (req, res) => {
  res.status(204).end(); // ack fast
  try {
    const entry = parseNotification(typeof req.body === 'string' ? req.body : '');
    if (!entry.videoId) return;
    if (alreadyHandled(`yt:${entry.videoId}`)) return;
    if (!isFreshUpload(entry)) { console.log('[youtube] stale entry skipped', entry.videoId); return; }
    const r = await announce({ creator: entry.author || 'Nuevo vídeo', platform: 'youtube', kind: 'upload' });
    console.log('[youtube] announced upload', entry.author, entry.videoId, '->', r.mediaId);
  } catch (e) {
    console.error('[youtube] handler failed:', e.message);
  }
});

// ---------- manual trigger (testing + review demo) ----------
app.post('/trigger/test', express.json(), async (req, res) => {
  if (!config.triggerSecret || req.header('X-Trigger-Secret') !== config.triggerSecret) {
    return res.status(401).json({ error: 'unauthorized' });
  }
  const { creator = 'CreatorTrigger', platform = 'twitch', kind = 'live', avatarUrl = null } = req.body || {};
  try {
    const r = await announce({ creator, platform, kind, avatarUrl });
    res.json({ ok: true, ...r });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  }
});

// ---------- admin: register creators to watch (protected) ----------
function adminOk(req) {
  return config.triggerSecret && req.header('X-Trigger-Secret') === config.triggerSecret;
}

app.post('/admin/twitch/subscribe', express.json(), async (req, res) => {
  if (!adminOk(req)) return res.status(401).json({ error: 'unauthorized' });
  const { login } = req.body || {};
  if (!login) return res.status(400).json({ error: 'falta login' });
  try {
    const user = await getUserId(login);
    const callback = `${config.publicBaseUrl}/webhooks/twitch`;
    const sub = await subscribeStreamOnline(user.id, callback);
    res.json({ ok: true, broadcaster: user.displayName, id: user.id, status: sub.data?.[0]?.status });
  } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

app.post('/admin/youtube/subscribe', express.json(), async (req, res) => {
  if (!adminOk(req)) return res.status(401).json({ error: 'unauthorized' });
  const { channelId } = req.body || {};
  if (!channelId) return res.status(400).json({ error: 'falta channelId' });
  try {
    const callback = `${config.publicBaseUrl}/webhooks/youtube`;
    await subscribeChannel(channelId, callback, 'subscribe');
    res.json({ ok: true, channelId, note: 'solicitud enviada; el hub verificará vía /webhooks/youtube' });
  } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

app.get('/admin/twitch/subscriptions', async (req, res) => {
  if (!adminOk(req)) return res.status(401).json({ error: 'unauthorized' });
  try { res.json(await listSubscriptions()); } catch (e) { res.status(500).json({ error: e.message }); }
});

// ---------- OAuth callbacks (real creator onboarding, later) ----------
app.get('/auth/instagram/callback', (req, res) => {
  res.type('text').send('CreatorTrigger: Instagram OAuth callback recibido. Puedes cerrar esta pestaña.');
});
app.get('/auth/tiktok/callback', (req, res) => {
  res.type('text').send('CreatorTrigger: TikTok OAuth callback recibido. Puedes cerrar esta pestaña.');
});

app.listen(config.port, () => {
  console.log(`CreatorTrigger server escuchando en :${config.port}`);
  console.log(`PUBLIC_BASE_URL = ${config.publicBaseUrl || '(sin definir)'}`);
});
