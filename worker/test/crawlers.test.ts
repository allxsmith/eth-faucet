import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// robots.txt and sitemap.xml in public/ (copied to dist/ by Vite, served as
// static assets): pages open to every crawler, the API closed to them.
const root = fileURLToPath(new URL('../../', import.meta.url));
const robots = readFileSync(`${root}public/robots.txt`, 'utf8');
const sitemap = readFileSync(`${root}public/sitemap.xml`, 'utf8');
const siteUrl = /^SITE_URL = "([^"]+)"/m.exec(readFileSync(`${root}wrangler.toml`, 'utf8'))?.[1];

/** robots.txt lines without comments or blank lines. */
const rules = robots
  .split('\n')
  .map((line) => line.replace(/#.*/, '').trim())
  .filter(Boolean);

describe('robots.txt', () => {
  it('has one group, for every crawler', () => {
    expect(rules.filter((line) => /^user-agent:/i.test(line))).toEqual(['User-agent: *']);
  });

  it('keeps crawlers off the API', () => {
    expect(rules).toContain('Disallow: /api/');
  });

  it('never blocks the pages or any named crawler', () => {
    const disallows = rules.filter((line) => /^disallow:/i.test(line));
    expect(disallows).toEqual(['Disallow: /api/']);
  });

  it('points to the sitemap on the live site', () => {
    expect(rules).toContain(`Sitemap: ${siteUrl}/sitemap.xml`);
  });
});

describe('sitemap.xml', () => {
  it('lists the home page on the live site', () => {
    expect(sitemap.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(sitemap).toContain('xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"');
    expect([...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])).toEqual([`${siteUrl}/`]);
  });
});
