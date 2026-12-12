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

  it('explains when X refuses to share the subscription', () => {
    const notice = authNotice('?auth=x-refused&provider=x');
    expect(notice?.color).toBe('danger');
    expect(notice?.text).toMatch(/X wouldn’t share that account’s subscription/);
  });

  it('says when the account can claim again', () => {
    const notice = authNotice('?auth=cooldown&provider=x&next=1800086400');
    expect(notice?.color).toBe('warning');
    expect(notice?.text).toMatch(/already claimed in the last 24 hours\. It can claim again after/);
  });

  it('ignores pages with no sign-in status', () => {
    expect(authNotice('')).toBeNull();
    expect(authNotice('?utm_source=x')).toBeNull();
  });
});
