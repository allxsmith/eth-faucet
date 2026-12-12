import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Link previews: index.html's Open Graph and X tags, and the images the
// Worker serves for them from public/ (copied to dist/ by Vite).
const root = fileURLToPath(new URL('../../', import.meta.url));
const html = readFileSync(`${root}index.html`, 'utf8');
const siteUrl = /^SITE_URL = "([^"]+)"/m.exec(readFileSync(`${root}wrangler.toml`, 'utf8'))?.[1];

function meta(attr: 'property' | 'name', key: string): string | undefined {
  const tag = html.match(new RegExp(`<meta\\s+${attr}="${key}"\\s+content="([^"]*)"`, 's'));
  return tag?.[1];
}

/** Width and height from a PNG's IHDR chunk. */
function pngSize(path: string): { width: number; height: number } {
  const bytes = readFileSync(path);
  expect(bytes.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  expect(bytes.subarray(12, 16).toString('ascii')).toBe('IHDR');
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

/** The public/ file a URL on this site points to. */
function publicFile(url: string): string {
  expect(url.startsWith(`${siteUrl}/`)).toBe(true);
  return `${root}public${new URL(url).pathname}`;
}

describe('social card', () => {
  it('has every Open Graph and X tag a link preview needs', () => {
    for (const key of [
      'og:type',
      'og:site_name',
      'og:url',
      'og:title',
      'og:description',
      'og:image',
      'og:image:type',
      'og:image:width',
      'og:image:height',
      'og:image:alt',
    ]) {
      expect(meta('property', key), key).toBeTruthy();
    }
    for (const key of ['twitter:card', 'twitter:title', 'twitter:description', 'twitter:image', 'twitter:image:alt']) {
      expect(meta('name', key), key).toBeTruthy();
    }
    expect(meta('name', 'twitter:card')).toBe('summary_large_image');
    expect(meta('property', 'og:url')).toBe(`${siteUrl}/`);
  });

  it('points og:image and twitter:image at the same absolute https PNG on this site', () => {
    const image = meta('property', 'og:image') ?? '';
    expect(image).toMatch(/^https:\/\/[^/]+\/.+\.png$/);
    expect(meta('name', 'twitter:image')).toBe(image);
    expect(meta('property', 'og:image:type')).toBe('image/png');
    expect(existsSync(publicFile(image))).toBe(true);
  });

  it('ships a 2x card (2400x1260, 1.91:1) the size the tags say, under 1 MB', () => {
    const file = publicFile(meta('property', 'og:image') ?? '');
    expect(pngSize(file)).toEqual({
      width: Number(meta('property', 'og:image:width')),
      height: Number(meta('property', 'og:image:height')),
    });
    expect(meta('property', 'og:image:width')).toBe('2400');
    expect(meta('property', 'og:image:height')).toBe('1260');
    expect(statSync(file).size).toBeLessThan(1024 * 1024);
    expect(existsSync(`${root}design/social-card.svg`)).toBe(true);
  });

  it('links a 180x180 home-screen icon that exists', () => {
    const href = /<link rel="apple-touch-icon" href="([^"]+)"/.exec(html)?.[1];
    expect(href).toBe('/apple-touch-icon.png');
    expect(pngSize(`${root}public${href}`)).toEqual({ width: 180, height: 180 });
  });

  it('lets caches keep the card and icon for a day', () => {
    const headers = readFileSync(`${root}public/_headers`, 'utf8');
    for (const path of ['/social-card.png', '/apple-touch-icon.png']) {
      const rule = new RegExp(`^${path.replace('.', '\\.')}\\n\\s+Cache-Control: public, max-age=86400`, 'm');
      expect(headers, path).toMatch(rule);
    }
  });
});
