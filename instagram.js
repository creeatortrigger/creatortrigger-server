// Publishes an image as an Instagram Story via the Content Publishing API.
// Two-step flow: create a media container (STORIES) then publish it.
// Docs: https://developers.facebook.com/docs/instagram-platform/content-publishing
import { config } from './config.js';

const BASE = () => `https://graph.facebook.com/${config.instagram.graphVersion}`;

async function graph(pathName, params) {
  const url = new URL(`${BASE()}/${pathName}`);
  const body = new URLSearchParams({ ...params, access_token: config.instagram.accessToken });
  const res = await fetch(url, { method: 'POST', body });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.error) {
    const e = json.error || {};
    throw new Error(`IG ${pathName} failed: ${res.status} ${e.message || JSON.stringify(json)}`);
  }
  return json;
}

// imageUrl must be a public https URL that Instagram's servers can fetch (JPEG).
export async function publishStory(imageUrl) {
  const igId = config.instagram.userId;
  // 1) create container
  const container = await graph(`${igId}/media`, { media_type: 'STORIES', image_url: imageUrl });
  const creationId = container.id;
  // 2) publish — may need a moment for the container to be ready; retry briefly.
  let lastErr;
  for (let i = 0; i < 6; i++) {
    try {
      const published = await graph(`${igId}/media_publish`, { creation_id: creationId });
      return { creationId, mediaId: published.id };
    } catch (err) {
      lastErr = err;
      if (!/not ready|Media ID is not available|9007|media is not ready/i.test(String(err.message))) throw err;
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
  throw lastErr;
}

// Sanity check the token + account (used by /healthz and setup).
export async function whoami() {
  const igId = config.instagram.userId;
  const url = new URL(`${BASE()}/${igId}`);
  url.searchParams.set('fields', 'id,username');
  url.searchParams.set('access_token', config.instagram.accessToken);
  const res = await fetch(url);
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.error) throw new Error(`IG whoami failed: ${json.error?.message || res.status}`);
  return json; // { id, username }
}
