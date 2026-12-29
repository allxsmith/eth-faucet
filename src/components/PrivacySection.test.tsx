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

  it('says the emails are read only for the once-a-day check and kept as 24-hour fingerprints', () => {
    render(<PrivacySection />);
    expect(
      screen.getByText(/We read your verified emails from GitHub and X only to stop the same person claiming twice a day/)
    ).toBeInTheDocument();
    expect(screen.getByText(/a fingerprint of each verified email on the account/)).toHaveTextContent(
      /deleted 24 hours after the claim\. The emails themselves are read, hashed and dropped\./
    );
  });

  it('says the ENS signing wallet is kept as a 24-hour fingerprint, apart from the wallet that got ETH', () => {
    render(<PrivacySection />);
    expect(screen.getByText(/a fingerprint of the wallet you sign with/)).toHaveTextContent(
      /a wallet with several \.eth names gets one claim a day\. It's deleted 24 hours after the claim\. It says nothing about where the ETH went/
    );
    expect(screen.getByText(/Anyone holding the server's secret/)).toHaveTextContent(
      /account, email or ENS signing wallet claimed in the last 24 hours/
    );
  });

  it("says one claim's fingerprints share a time, so they can be told to belong together", () => {
    render(<PrivacySection />);
    expect(screen.getByText(/The fingerprints kept for one claim/)).toHaveTextContent(
      /share the same time\..*how many emails the account has, though not whose they are, and could line that time up with a transfer on-chain\./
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
      screen.getByText(/We read your verified emails from GitHub only to stop the same person claiming twice a day/)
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
