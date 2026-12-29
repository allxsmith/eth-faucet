import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Env } from '../src/env';
import {
  authorizeUrl,
  githubPaidPlans,
  isPaidGithub,
  isPremiumX,
  normalizeEmail,
  parseCreatedAt,
  verifiedEmails,
  MAX_VERIFIED_EMAILS,
} from '../src/providers';

const env = {
  SITE_URL: 'https://faucet.example.com/',
  GITHUB_CLIENT_ID: 'gh-id',
  X_CLIENT_ID: 'x-id',
} as Env;

describe('isPaidGithub', () => {
  it.each([
    [{ plan: { name: 'pro' } }, true],
    [{ plan: { name: 'Pro' } }, true],
    [{ plan: { name: 'medium' } }, true],
    [{ plan: { name: 'free' } }, false],
    [{ plan: null }, false],
    [{}, false],
  ])('%j is paid: %s', (user, paid) => {
    expect(isPaidGithub(user)).toBe(paid);
  });

  it('uses GITHUB_PAID_PLANS when set', () => {
    const plans = githubPaidPlans({ ...env, GITHUB_PAID_PLANS: 'pro' });
    expect(isPaidGithub({ plan: { name: 'medium' } }, plans)).toBe(false);
    expect(isPaidGithub({ plan: { name: 'pro' } }, plans)).toBe(true);
  });
});

describe('isPremiumX', () => {
  it.each([
    [{ subscription_type: 'Basic' }, false],
    [{ subscription_type: 'Basic', verified_type: 'blue' }, false],
    [{ subscription_type: 'Premium' }, true],
    [{ subscription_type: 'PremiumPlus' }, true],
    [{ subscription_type: 'None', verified_type: 'blue' }, false],
    [{ verified_type: 'blue' }, true],
    [{ verified_type: 'business' }, false],
    [{ verified_type: 'government' }, false],
    [{ verified_type: 'none' }, false],
    [{}, false],
  ])('%j is Premium: %s', (user, premium) => {
    expect(isPremiumX(user)).toBe(premium);
  });
});

describe('authorizeUrl', () => {
  it('asks GitHub only for read:user and user:email, with PKCE and state', () => {
    const url = new URL(authorizeUrl('github', env, 'st', 'ch'));
    expect(url.origin + url.pathname).toBe('https://github.com/login/oauth/authorize');
    expect(url.searchParams.get('scope')).toBe('read:user user:email');
    expect(url.searchParams.get('state')).toBe('st');
    expect(url.searchParams.get('code_challenge')).toBe('ch');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('redirect_uri')).toBe(
      'https://faucet.example.com/api/auth/github/callback'
    );
  });

  it('asks X only for users.read and tweet.read', () => {
    const url = new URL(authorizeUrl('x', env, 'st', 'ch'));
    expect(url.origin + url.pathname).toBe('https://x.com/i/oauth2/authorize');
    expect(url.searchParams.get('scope')).toBe('users.read tweet.read');
    expect(url.searchParams.get('response_type')).toBe('code');
  });

  it('asks X for users.email too, only with X_REQUEST_EMAIL on', () => {
    for (const [value, scope] of [
      ['true', 'users.read tweet.read users.email'],
      ['TRUE', 'users.read tweet.read users.email'],
      ['false', 'users.read tweet.read'],
      ['', 'users.read tweet.read'],
    ]) {
      const url = new URL(authorizeUrl('x', { ...env, X_REQUEST_EMAIL: value }, 'st', 'ch'));
      expect(url.searchParams.get('scope')).toBe(scope);
    }
  });
});

describe('normalizeEmail', () => {
  it('gives one form per mailbox', () => {
    expect(normalizeEmail('  Whale@Example.COM ')).toBe('whale@example.com');
    expect(normalizeEmail('whale+faucet@example.com')).toBe('whale@example.com');
    expect(normalizeEmail('Big.Whale+x@gmail.com')).toBe('bigwhale@gmail.com');
    expect(normalizeEmail('big.whale@googlemail.com')).toBe('bigwhale@gmail.com');
    // Dots count outside Gmail.
    expect(normalizeEmail('big.whale@example.com')).toBe('big.whale@example.com');
  });

  it("turns down what isn't an email", () => {
    for (const value of [undefined, null, 42, '', 'whale', '@example.com', 'whale@', 'whale@localhost', 'a b@example.com', 'a@b@example.com', '+tag@example.com']) {
      expect(normalizeEmail(value)).toBeNull();
    }
  });
});

describe('verifiedEmails', () => {
  const verified = (count: number, from = 0) =>
    Array.from({ length: count }, (_, i) => ({ email: `whale${from + i}@example.com`, verified: true, primary: false }));

  it('gives every email GitHub has verified, primary or not, each mailbox once', () => {
    expect(
      verifiedEmails([
        { email: 'other@example.com', verified: true, primary: false },
        { email: 'Whale@Example.com', verified: true, primary: true },
        { email: 'whale+faucet@example.com', verified: true, primary: false },
        { email: 'claimed-by-nobody@example.com', verified: false, primary: false },
      ])
    ).toEqual(['other@example.com', 'whale@example.com']);
  });

  it("leaves out GitHub's own no-reply addresses, and entries that aren't emails", () => {
    expect(
      verifiedEmails([
        { email: '583231+whalefan@users.noreply.github.com', verified: true },
        { email: 'not an email', verified: true },
        { email: 'whale@example.com', verified: 'true' },
        null,
        'whale@example.com',
      ])
    ).toEqual([]);
  });

  it('gives null, never a part of the list, when there are too many to check', () => {
    expect(verifiedEmails(verified(MAX_VERIFIED_EMAILS))).toHaveLength(MAX_VERIFIED_EMAILS);
    expect(verifiedEmails(verified(MAX_VERIFIED_EMAILS + 1))).toBeNull();
    // A full page may hide verified emails on the next one.
    expect(verifiedEmails(verified(100).map(entry => ({ ...entry, verified: false })))).toBeNull();
  });
});

describe('parseCreatedAt', () => {
  it('reads the ISO dates GitHub and X give, and nothing else', () => {
    expect(parseCreatedAt('2015-01-01T00:00:00Z')).toBe(1_420_070_400);
    expect(parseCreatedAt('2015-01-01T00:00:00.000Z')).toBe(1_420_070_400);
    expect(parseCreatedAt(undefined)).toBeNull();
    expect(parseCreatedAt('not a date')).toBeNull();
    expect(parseCreatedAt(1_420_070_400)).toBeNull();
  });
});

describe('X email switch', () => {
  it('is the same in wrangler.toml and the site config, so the Privacy section matches what X is asked', () => {
    const root = fileURLToPath(new URL('../../', import.meta.url));
    const toml = readFileSync(`${root}wrangler.toml`, 'utf8');
    const worker = /^X_REQUEST_EMAIL = "([^"]+)"/m.exec(toml)?.[1];
    // src/config.ts is read as text: it uses Vite's import.meta.env, which the worker build doesn't have.
    const site = /^\s*xRequestsEmail: (true|false)\b/m.exec(readFileSync(`${root}src/config.ts`, 'utf8'))?.[1];
    expect(worker).toMatch(/^(true|false)$/);
    expect(site).toBe(worker);
  });
});
