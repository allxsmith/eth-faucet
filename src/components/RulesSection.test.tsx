import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RulesSection } from './RulesSection';

// The X email switch is a build-time setting; flip it per test.
const flags = vi.hoisted(() => ({ xRequestsEmail: true }));
vi.mock('../config', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../config')>();
  return {
    ...actual,
    SITE: new Proxy(actual.SITE, {
      get: (target, key) => (key === 'xRequestsEmail' ? flags.xRequestsEmail : Reflect.get(target, key)),
    }),
  };
});

describe('RulesSection', () => {
  afterEach(() => {
    flags.xRequestsEmail = true;
  });

  it('says linked GitHub and X accounts, and the names in one wallet, share a claim', () => {
    render(<RulesSection />);
    expect(screen.getByText('Linked accounts')).toBeInTheDocument();
    expect(
      screen.getByText(/GitHub and X accounts that share a verified email get one claim between them, and so do all the \.eth names in one wallet/)
    ).toBeInTheDocument();
  });

  it("doesn't promise the shared email check while X email is off", () => {
    flags.xRequestsEmail = false;
    render(<RulesSection />);
    expect(screen.getByText('All the .eth names in one wallet get one claim between them')).toBeInTheDocument();
    expect(screen.queryByText(/share a verified email/)).not.toBeInTheDocument();
  });
});
