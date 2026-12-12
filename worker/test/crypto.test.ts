import { describe, expect, it } from 'vitest';
import { accountFingerprint, pkceChallenge, signToken, verifyToken } from '../src/crypto';

describe('accountFingerprint', () => {
  it('is stable, 64 hex characters, and does not contain the account id', async () => {
    const a = await accountFingerprint('secret', 'github', '583231');
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(a).toBe(await accountFingerprint('secret', 'github', '583231'));
    expect(a).not.toContain('583231');
  });

  it('differs by provider and by secret', async () => {
    const a = await accountFingerprint('secret', 'github', '42');
    expect(await accountFingerprint('secret', 'x', '42')).not.toBe(a);
    expect(await accountFingerprint('other', 'github', '42')).not.toBe(a);
  });
});

describe('signToken and verifyToken', () => {
  it('round-trips a payload before it expires', async () => {
    const token = await signToken({ exp: 200, fp: 'abc' }, 's');
    expect(await verifyToken(token, 's', 100)).toEqual({ exp: 200, fp: 'abc' });
  });

  it('refuses expired, tampered, wrongly keyed and malformed tokens', async () => {
    const token = await signToken({ exp: 200, fp: 'abc' }, 's');
    expect(await verifyToken(token, 's', 200)).toBeNull();
    expect(await verifyToken(token, 'not-s', 100)).toBeNull();
    const [body, sig] = token.split('.');
    const forged = Buffer.from(JSON.stringify({ exp: 200, fp: 'xyz' })).toString('base64url');
    expect(await verifyToken(`${forged}.${sig}`, 's', 100)).toBeNull();
    expect(await verifyToken(`${body}.${sig}.extra`, 's', 100)).toBeNull();
    expect(await verifyToken('garbage', 's', 100)).toBeNull();
    expect(await verifyToken(undefined, 's', 100)).toBeNull();
  });
});

describe('pkceChallenge', () => {
  it('matches the RFC 7636 example', async () => {
    expect(await pkceChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe(
      'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM'
    );
  });
});
