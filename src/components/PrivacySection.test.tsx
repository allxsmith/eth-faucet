import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PrivacySection } from './PrivacySection';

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

describe('PrivacySection', () => {
  afterEach(() => {
    flags.xRequestsEmail = true;
  });

  it('says the email is read only for the once-a-day check and kept as a 24-hour fingerprint', () => {
    render(<PrivacySection />);
    expect(
      screen.getByText(/We read your verified email from GitHub and X only to stop the same email claiming twice a day/)
    ).toBeInTheDocument();
    expect(screen.getByText(/a fingerprint of your verified email/)).toHaveTextContent(
      /deleted 24 hours after the claim\. The email itself is read, hashed and dropped\./
    );
  });

  it('names the email permissions for GitHub and X when X email is on', () => {
    render(<PrivacySection />);
    expect(screen.getByText(/with the user:email permission/)).toBeInTheDocument();
    expect(screen.getByText(/X: your subscription type/)).toHaveTextContent(
      "X: your subscription type, with the users.read and tweet.read permissions, and your confirmed email, with the users.email permission. We can't post for you."
    );
  });

  it('leaves X out of the email text while X email is off', () => {
    flags.xRequestsEmail = false;
    render(<PrivacySection />);
    expect(
      screen.getByText(/We read your verified email from GitHub only to stop the same email claiming twice a day/)
    ).toBeInTheDocument();
    expect(screen.getByText(/X: your subscription type/)).toHaveTextContent(
      "X: your subscription type, with the users.read and tweet.read permissions. We can't post for you."
    );
  });

  it('says the analytics are cookieless and count steps, never who', () => {
    render(<PrivacySection />);
    expect(screen.getByText(/Our analytics are cookieless/)).toBeInTheDocument();
    expect(screen.getByText(/Visit counts from Cloudflare Web Analytics/)).toHaveTextContent(
      /sets no cookie, doesn't keep your IP/
    );
    expect(screen.getByText(/A count of each sign-in and claim step/)).toHaveTextContent(
      /Claims are counted without GitHub, X or ENS\. No country, IP or anything about who\./
    );
    expect(screen.getByText(/Each sign-in and claim count has a time/)).toHaveTextContent(/never which account/);
  });

  it('says the running totals hold nothing about who', () => {
    render(<PrivacySection />);
    expect(screen.getByText(/Two running totals since the faucet opened/)).toHaveTextContent(
      /Nothing about who, and no wallet or transaction\./
    );
  });
});
