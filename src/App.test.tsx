import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from './App';
import type { FaucetClient } from './api/faucet';

const TX = '0x' + 'ab'.repeat(32);

const instantFaucet: FaucetClient = {
  isDemo: true,
  claim: async () => ({ txHash: TX, amountEth: 1 }),
};

const ADDRESS = '0x' + '1'.repeat(40);

async function claim(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText(/sepolia address or ens name/i), ADDRESS);
  await user.click(screen.getByRole('button', { name: /send me/i }));
}

describe('App', () => {
  it('renders all ten sections', () => {
    render(<App client={instantFaucet} />);
    expect(screen.getByRole('navigation', { name: /main navigation/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /real-sized sepolia drops/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /claim 1 sepolia eth/i })).toBeInTheDocument();
    for (const name of [/faucet at a glance/i, /activity/i, /recent claims/i, /rules and limits/i, /faq/i]) {
      expect(screen.getByRole('heading', { name })).toBeInTheDocument();
    }
    expect(screen.getByText(/this whole page is bestax-bulma/i)).toBeInTheDocument();
    expect(screen.getByRole('contentinfo')).toBeInTheDocument();
  });

  it('says when it is in demo mode', () => {
    render(<App client={instantFaucet} />);
    expect(screen.getByText(/demo mode/i)).toBeInTheDocument();
  });

  it('shows an error for a bad address and does not claim', async () => {
    const user = userEvent.setup();
    let called = false;
    render(<App client={{ isDemo: true, claim: async () => ((called = true), { txHash: TX, amountEth: 1 }) }} />);
    await user.type(screen.getByLabelText(/sepolia address or ens name/i), '0x123');
    await user.click(screen.getByRole('button', { name: /send me/i }));
    expect(screen.getByText(/40 hex characters/i)).toBeInTheDocument();
    expect(called).toBe(false);
  });

  it('shows the built-with modal after the first claim, then a notification', async () => {
    const user = userEvent.setup();
    render(<App client={instantFaucet} />);

    await claim(user);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/is on its way/i)).toBeInTheDocument();
    const site = within(dialog).getByRole('link', { name: /see bestax\.io/i });
    expect(site).toHaveAttribute('href', expect.stringContaining('utm_source=faucet'));
    expect(within(dialog).getByRole('link', { name: /star it on github/i })).toHaveAttribute(
      'href',
      expect.stringContaining('github.com/allxsmith/bestax')
    );

    await user.click(within(dialog).getByText('Close', { selector: 'button' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await claim(user);
    expect(await screen.findByText(/is on its way/i)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
