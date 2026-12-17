// CreatorTrigger server config — all secrets come from the environment.
// Copy .env.example to .env and fill in values, or set real env vars in prod.
import 'dotenv/config';

function req(name, fallback = undefined) {
  const v = process.env[name] ?? fallback;
  return v;
}

export const config = {
  port: parseInt(process.env.PORT || '8787', 10),

  // Public base URL where this server is reachable (e.g. https://api.creatortrigger.com).
  // Used to build the image_url that Instagram fetches when publishing a story.
  publicBaseUrl: (process.env.PUBLIC_BASE_URL || '').replace(/\/$/, ''),

  // Shared secret protecting the manual /trigger/test endpoint.
  triggerSecret: process.env.TRIGGER_SECRET || '',

  instagram: {
    // Instagram Business account id (e.g. 17841466054451614 for @creatortriggerapp).
    userId: req('IG_USER_ID', ''),
    // Never-expiring system-user access token with instagram_content_publish.
    accessToken: req('IG_ACCESS_TOKEN', ''),
    graphVersion: process.env.IG_GRAPH_VERSION || 'v21.0',
  },

  twitch: {
    clientId: req('TWITCH_CLIENT_ID', ''),
    clientSecret: req('TWITCH_CLIENT_SECRET', ''),
    // Secret used to sign/verify EventSub webhook payloads (10-100 chars).
    eventSubSecret: req('TWITCH_EVENTSUB_SECRET', ''),
  },

  youtube: {
    // PubSubHubbub hub + verify token for WebSub subscriptions.
    hub: process.env.YOUTUBE_HUB || 'https://pubsubhubbub.appspot.com/subscribe',
    verifyToken: process.env.YOUTUBE_VERIFY_TOKEN || '',
  },
};

export function assertInstagramConfigured() {
  const miss = [];
  if (!config.instagram.userId) miss.push('IG_USER_ID');
  if (!config.instagram.accessToken) miss.push('IG_ACCESS_TOKEN');
  if (!config.publicBaseUrl) miss.push('PUBLIC_BASE_URL');
  if (miss.length) throw new Error('Instagram no configurado, faltan: ' + miss.join(', '));
}
