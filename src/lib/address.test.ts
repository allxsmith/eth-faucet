import { describe, expect, it } from 'vitest';
import { checkRecipient, shortAddress } from './address';

describe('checkRecipient', () => {
  it('accepts a hex address', () => {
    expect(checkRecipient('0x' + 'a'.repeat(40))).toEqual({ valid: true, kind: 'address' });
  });

  it('accepts an ENS name and trims spaces', () => {
    expect(checkRecipient('  vitalik.eth ')).toEqual({ valid: true, kind: 'ens' });
  });

  it('rejects empty input', () => {
    expect(checkRecipient('   ').valid).toBe(false);
  });

  it('explains a short hex address', () => {
    const result = checkRecipient('0x1234');
    expect(result.valid).toBe(false);
    if (!result.valid) expect(result.reason).toMatch(/40 hex/);
  });

  it('rejects other text', () => {
    expect(checkRecipient('hello world').valid).toBe(false);
  });
});

describe('shortAddress', () => {
  it('keeps the start and end', () => {
    expect(shortAddress('0x1234567890abcdef1234567890abcdef12345678')).toBe('0x1234…5678');
  });
});
