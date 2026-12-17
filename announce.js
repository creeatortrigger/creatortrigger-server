// The shared pipeline every trigger funnels into:
// render the story JPEG -> host it at a public URL -> publish it as an IG story.
import { config, assertInstagramConfigured } from './config.js';
import { renderStoryJpeg } from './story-image.js';
import { publishStory } from './instagram.js';
import { putImage } from './store.js';

// Optionally fetch a creator avatar and inline it as a data URI for the story.
async function fetchAvatarDataUri(url) {
  if (!url) return null;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) return null;
    const type = res.headers.get('content-type') || 'image/jpeg';
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > 3_000_000) return null;
    return `data:${type};base64,${buf.toString('base64')}`;
  } catch { return null; }
}

export async function announce({ creator, platform = 'twitch', kind = 'live', avatarUrl = null }) {
  assertInstagramConfigured();
  const avatarDataUri = await fetchAvatarDataUri(avatarUrl);
  const jpeg = await renderStoryJpeg({ creator, platform, kind, avatarDataUri });
  const id = putImage(jpeg, 'image/jpeg');
  const imageUrl = `${config.publicBaseUrl}/story/${id}.jpg`;
  const result = await publishStory(imageUrl);
  return { ...result, imageUrl, creator, platform, kind };
}
