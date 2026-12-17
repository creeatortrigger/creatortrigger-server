// Renders a 1080x1920 Instagram-story PNG announcing a creator's live/upload.
// satori builds an SVG from a flexbox element tree; resvg rasterises it to PNG.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import satori from 'satori';
import { Resvg } from '@resvg/resvg-js';
import { Jimp } from 'jimp';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FONT_DIR = path.resolve(__dirname, 'node_modules/@fontsource/archivo/files');

function font(weight) {
  return fs.readFileSync(path.join(FONT_DIR, `archivo-latin-${weight}-normal.woff`));
}

const FONTS = [
  { name: 'Archivo', data: font(400), weight: 400, style: 'normal' },
  { name: 'Archivo', data: font(700), weight: 700, style: 'normal' },
  { name: 'Archivo', data: font(800), weight: 800, style: 'normal' },
  { name: 'Archivo', data: font(900), weight: 900, style: 'normal' },
];

const INK = '#0B1020';
const ACCENT = '#FF4D2E';

// Rasterise the brand logo SVG to a PNG data URI once (satori renders raster imgs reliably).
const LOGO_SVG = path.resolve(__dirname, 'logo.svg');
let LOGO_DATA_URI = null;
try {
  const svg = fs.readFileSync(LOGO_SVG, 'utf8');
  const png = new Resvg(svg, { fitTo: { mode: 'width', value: 192 } }).render().asPng();
  LOGO_DATA_URI = 'data:image/png;base64,' + png.toString('base64');
} catch { /* fall back to glyph below */ }

// Per-platform accent + label.
const PLATFORMS = {
  twitch: { name: 'Twitch', color: '#9146FF', live: 'EN DIRECTO', upload: 'NUEVO CLIP' },
  youtube: { name: 'YouTube', color: '#FF0033', live: 'EN DIRECTO', upload: 'NUEVO VÍDEO' },
  kick: { name: 'Kick', color: '#53FC18', live: 'EN DIRECTO', upload: 'NUEVO CLIP' },
};

function initials(name) {
  const parts = String(name || '?').trim().split(/\s+/).slice(0, 2);
  return parts.map((p) => p[0] ? p[0].toUpperCase() : '').join('') || '?';
}

// el(tag-ignored, style, children) helper producing satori's React-element shape.
function h(type, props, ...children) {
  return { type, props: { ...props, children: children.length <= 1 ? children[0] : children } };
}
const div = (style, ...children) => h('div', { style }, ...children);
const span = (style, text) => h('div', { style }, text);

export function buildStoryTree({ creator, platform = 'twitch', kind = 'live', avatarDataUri = null }) {
  const p = PLATFORMS[platform] || PLATFORMS.twitch;
  const status = kind === 'live' ? p.live : p.upload;
  const action = kind === 'live' ? 'está en directo ahora' : 'acaba de publicar';

  const avatar = avatarDataUri
    ? h('img', { src: avatarDataUri, width: 300, height: 300, style: { borderRadius: 300 } })
    : div(
        {
          width: 300, height: 300, borderRadius: 300,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          background: 'linear-gradient(160deg,#D93A1B,#3A0E05)',
          color: '#fff', fontSize: 120, fontWeight: 900, fontFamily: 'Archivo',
        },
        initials(creator)
      );

  return div(
    {
      width: 1080, height: 1920, display: 'flex', flexDirection: 'column',
      background: INK, fontFamily: 'Archivo', position: 'relative',
      padding: '110px 90px', justifyContent: 'space-between',
    },
    // soft orange glow top-right
    div({
      position: 'absolute', top: -260, right: -200, width: 760, height: 760,
      borderRadius: 760, background: ACCENT, opacity: 0.22, filter: 'blur(40px)', display: 'flex',
    }),

    // ---- header: logo mark + wordmark ----
    div(
      { display: 'flex', alignItems: 'center' },
      (LOGO_DATA_URI
        ? h('img', { src: LOGO_DATA_URI, width: 96, height: 96, style: { borderRadius: 26, marginRight: 26 } })
        : div(
            {
              width: 96, height: 96, borderRadius: 26, background: '#111831',
              border: `3px solid ${ACCENT}`, display: 'flex', alignItems: 'center',
              justifyContent: 'center', marginRight: 26,
            },
            span({ color: ACCENT, fontSize: 64, fontWeight: 900, display: 'flex' }, 'C')
          )),
      span({ color: '#fff', fontSize: 46, fontWeight: 800, letterSpacing: -1 }, 'CreatorTrigger')
    ),

    // ---- center: status + avatar + name ----
    div(
      { display: 'flex', flexDirection: 'column', alignItems: 'flex-start' },
      div(
        {
          display: 'flex', alignItems: 'center', background: ACCENT, color: '#fff',
          fontSize: 54, fontWeight: 900, padding: '20px 40px', borderRadius: 999,
          letterSpacing: 2, marginBottom: 60,
        },
        status
      ),
      div(
        { display: 'flex', alignItems: 'center', marginBottom: 54 },
        div({ display: 'flex', padding: 8, borderRadius: 320, border: `6px solid ${ACCENT}`, marginRight: 44 }, avatar),
        div(
          { display: 'flex', flexDirection: 'column' },
          span({ color: '#8C96AD', fontSize: 40, fontWeight: 700, marginBottom: 6 }, p.name),
          span({ color: '#fff', fontSize: 92, fontWeight: 900, letterSpacing: -2, lineHeight: 1 }, creator)
        )
      ),
      span({ color: '#C8CEDC', fontSize: 56, fontWeight: 700 }, action)
    ),

    // ---- footer: CTA pill ----
    div(
      {
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: '#fff', color: INK, fontSize: 52, fontWeight: 900,
        padding: '34px 0', borderRadius: 999, width: '100%',
      },
      `Míralo en ${p.name}`
    )
  );
}

export async function renderStoryPng(opts) {
  const tree = buildStoryTree(opts);
  const svg = await satori(tree, { width: 1080, height: 1920, fonts: FONTS });
  const resvg = new Resvg(svg, { fitTo: { mode: 'width', value: 1080 } });
  return resvg.render().asPng();
}

// Instagram story images must be JPEG. Convert the rendered PNG.
export async function renderStoryJpeg(opts) {
  const png = await renderStoryPng(opts);
  const img = await Jimp.read(png);
  return img.getBuffer('image/jpeg', { quality: 90 });
}
