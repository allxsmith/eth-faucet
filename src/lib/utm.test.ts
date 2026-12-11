import { describe, expect, it } from 'vitest';
import { withUtm } from './utm';

describe('withUtm', () => {
  it('adds the faucet UTM parameters', () => {
    const url = new URL(withUtm('https://bestax.io', 'modal-site'));
    expect(url.searchParams.get('utm_source')).toBe('faucet');
    expect(url.searchParams.get('utm_campaign')).toBe('built-with-bestax');
    expect(url.searchParams.get('utm_content')).toBe('modal-site');
  });

  it('keeps an existing path', () => {
    expect(withUtm('https://github.com/allxsmith/bestax', 'x')).toMatch(
      /^https:\/\/github\.com\/allxsmith\/bestax\?/
    );
  });
});
