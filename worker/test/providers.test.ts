import { describe, expect, it } from 'vitest';
import type { Env } from '../src/env';
import { authorizeUrl, githubPaidPlans, isPaidGithub, isPremiumX, parseCreatedAt } from '../src/providers';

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
  it('asks GitHub only for read:user, with PKCE and state', () => {
    const url = new URL(authorizeUrl('github', env, 'st', 'ch'));
    expect(url.origin + url.pathname).toBe('https://github.com/login/oauth/authorize');
    expect(url.searchParams.get('scope')).toBe('read:user');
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
