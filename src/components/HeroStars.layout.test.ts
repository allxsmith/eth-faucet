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

  it('puts the gold star top right, in the sky above the headline', () => {
    const battle = rule(narrow, '.hero-star.is-battle');
    // Top offset plus the 2.75rem button stays within about the 3rem of sky.
    expect(rem(battle.top) + 2.75).toBeLessThanOrEqual(3.2);
    expect(battle.right).toBeDefined();
  });

  it('puts blue on the left and teal on the right, in the margins, at different heights', () => {
    const earth = rule(narrow, '.hero-star.is-earth');
    const home = rule(narrow, '.hero-star.is-home');
    expect(rem(earth.left)).toBeLessThanOrEqual(0.25);
    expect(rem(home.right)).toBeLessThanOrEqual(0.25);
    // The teal star no longer hangs from the bottom, under the claim card.
    expect(home.bottom).toBe('auto');
    expect(home.left).toBe('auto');
    const share = (top: string) => Number(/calc\((\d+)s?vh - /.exec(top)?.[1]);
    expect(share(earth.top)).toBeGreaterThan(25);
    expect(share(home.top)).toBeLessThan(75);
    expect(Math.abs(share(home.top) - share(earth.top))).toBeGreaterThanOrEqual(15);
  });

  it('on tablets keeps the side stars in the 4.5rem margins, at different heights', () => {
    const tablet = mediaBlock('screen and (min-width: 769px) and (max-width: 1023px)');
    const earth = rule(tablet, '.hero-star.is-earth');
    const home = rule(tablet, '.hero-star.is-home');
    expect(rem(earth.left) + 2.75).toBeLessThanOrEqual(4.5);
    expect(rem(home.right) + 2.75).toBeLessThanOrEqual(4.5);
    expect(earth.top).not.toBe(home.top);
  });

  it('lets taps pass through the plain star cluster', () => {
    const cluster = rule(css, '.hero-star-cluster');
    expect(cluster['pointer-events']).toBe('none');
  });

  it('keeps the laptop and desktop spots as they were', () => {
    const desktop = css.slice(0, css.indexOf('@media screen and (max-width: 1023px)'));
    expect(rule(desktop, '.hero-star.is-earth')).toMatchObject({ top: '42%', left: '0.25rem' });
    expect(rule(desktop, '.hero-star.is-home')).toMatchObject({ bottom: '0.5rem', left: '46%' });
    expect(rule(desktop, '.hero-star.is-battle')).toMatchObject({ top: '0.75rem', right: '0.75rem' });
  });
});
