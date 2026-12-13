import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Read as plain text: Vitest doesn't load the page's CSS into jsdom.
const css = readFileSync(resolve(__dirname, '../index.css'), 'utf8');

/** The rules inside the first @media block that starts with this query. */
function mediaBlock(query: string) {
  const start = css.indexOf(`@media ${query} {`);
  expect(start, `no @media ${query} block`).toBeGreaterThan(-1);
  let depth = 0;
  for (let i = css.indexOf('{', start); i < css.length; i += 1) {
    if (css[i] === '{') depth += 1;
    if (css[i] === '}') depth -= 1;
    if (depth === 0) return css.slice(start, i + 1);
  }
  throw new Error('unclosed @media block');
}

/** The declarations of one selector inside a block, as a map. */
function rule(block: string, selector: string) {
  const at = block.indexOf(`${selector} {`);
  expect(at, `no ${selector} rule`).toBeGreaterThan(-1);
  const body = block.slice(block.indexOf('{', at) + 1, block.indexOf('}', at));
  return Object.fromEntries(
    body
      .split(';')
      .map(line => line.split(':').map(part => part.trim()))
      .filter(([name, value]) => name && value)
  );
}

const rem = (value: string) => Number.parseFloat(value);

describe('hero stars on phones and tablets', () => {
  const narrow = mediaBlock('screen and (max-width: 1023px)');

  it('gives every star a tap target of at least 44px (2.75rem)', () => {
    const star = rule(narrow, '.hero-star');
    expect(rem(star.width)).toBeGreaterThanOrEqual(2.75);
    expect(rem(star.height)).toBeGreaterThanOrEqual(2.75);
  });

  it('puts all three in the open sky above the headline, inside the 3rem top padding', () => {
    for (const scene of ['battle', 'earth', 'home']) {
      const star = rule(narrow, `.hero-star.is-${scene}`);
      expect(star.top, scene).toBeDefined();
      // Top offset plus the 2.75rem button stays within about the 3rem of sky.
      expect(rem(star.top) + 2.75, scene).toBeLessThanOrEqual(3.2);
    }
    // The teal star no longer hangs from the bottom, under the claim card.
    expect(rule(narrow, '.hero-star.is-home').bottom).toBe('auto');
  });

  it('keeps the laptop and desktop spots as they were', () => {
    const desktop = css.slice(0, css.indexOf('@media screen and (max-width: 1023px)'));
    expect(rule(desktop, '.hero-star.is-earth')).toMatchObject({ top: '42%', left: '0.25rem' });
    expect(rule(desktop, '.hero-star.is-home')).toMatchObject({ bottom: '0.5rem', left: '46%' });
    expect(rule(desktop, '.hero-star.is-battle')).toMatchObject({ top: '0.75rem', right: '0.75rem' });
  });
});
