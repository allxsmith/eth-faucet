import { describe, expect, it } from 'vitest';
import { authNotice } from './authNotice';

describe('authNotice', () => {
  it('confirms a good sign-in', () => {
    expect(authNotice('?auth=ok&provider=github')).toEqual({
      color: 'success',
      text: expect.stringMatching(/verified with your github pro account/i),
    });
  });

  it('explains a free account, per provider', () => {
    expect(authNotice('?auth=not-paid&provider=x')?.text).toMatch(/isn’t on X Premium/);
    expect(authNotice('?auth=not-paid&provider=github')?.text).toMatch(/isn’t on GitHub Pro/);
  });

  it('says when the account can claim again', () => {
    const notice = authNotice('?auth=cooldown&provider=x&next=1800086400');
    expect(notice?.color).toBe('warning');
    expect(notice?.text).toMatch(/already claimed in the last 24 hours\. It can claim again after/);
  });

  it('says when another account with the same email already claimed', () => {
    const notice = authNotice('?auth=email-cooldown&provider=x&next=1800086400');
    expect(notice?.color).toBe('warning');
    expect(notice?.text).toMatch(/same email already claimed in the last 24 hours, through GitHub or X\. It can claim again after/);
  });

  it('says when a GitHub account has too many emails to check, and what to do instead', () => {
    const notice = authNotice('?auth=too-many-emails&provider=github');
    expect(notice?.color).toBe('warning');
    expect(notice?.text).toMatch(/too many verified emails.*another way to sign in/);
  });

  it('says when sign-in is busy, without blaming the account', () => {
    const notice = authNotice('?auth=busy&provider=x');
    expect(notice?.color).toBe('warning');
    expect(notice?.text).toMatch(/X Premium sign-in is busy right now/);
    expect(notice?.text).toMatch(/another way to sign in/);
  });

  it('says when a sign-in has reached its limit for today', () => {
    const notice = authNotice('?auth=limit&provider=x');
    expect(notice?.color).toBe('warning');
    expect(notice?.text).toMatch(/X Premium sign-in has reached its limit for today/);
    expect(notice?.text).toMatch(/try again tomorrow/);
  });

  it('says sign-in is paused while the faucet is empty', () => {
    const notice = authNotice('?auth=empty&provider=x');
    expect(notice?.color).toBe('warning');
    expect(notice?.text).toMatch(/out of Sepolia ETH right now, so sign-in is paused/);
  });

  it('says this browser already claimed, and when it can again', () => {
    const notice = authNotice('?auth=browser&provider=x&next=1800086400');
    expect(notice?.color).toBe('warning');
    expect(notice?.text).toMatch(/This browser already claimed in the last 24 hours\. It can claim again after/);
    expect(authNotice('?auth=browser&provider=x')?.text).toBe('This browser already claimed in the last 24 hours.');
  });

  it('turns away VPNs, Tor, cloud servers and new accounts', () => {
    expect(authNotice('?auth=network&provider=x')?.text).toMatch(/VPNs, Tor and cloud servers/);
    expect(authNotice('?auth=human&provider=x')?.text).toMatch(/human check didn't pass/);
    expect(authNotice('?auth=paused&provider=github')?.text).toMatch(/paused for maintenance/);
    expect(authNotice('?auth=too-new&provider=github')?.text).toBe(
      "That GitHub Pro account is less than 30 days old, so it can't claim yet."
    );
  });

  it('ignores pages with no sign-in status', () => {
    expect(authNotice('')).toBeNull();
    expect(authNotice('?utm_source=x')).toBeNull();
  });
});
