import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from './App';
import { createDemoFaucet, type FaucetClient } from './api/faucet';
import { DEMO_FAUCET_ADDRESS } from './data/demoStats';

const TX = '0x' + 'ab'.repeat(32);
const ADDRESS = '0x' + '1'.repeat(40);

/** The demo client, but instant and with a fixed tx hash. */
function instantFaucet(onClaim: () => void = () => {}): FaucetClient {
  const demo = createDemoFaucet(0);
  return {
    ...demo,
    claim: async recipient => {
      onClaim();
      await demo.claim(recipient);
      return { txHash: TX, amountEth: 1 };
    },
  };
}

type User = ReturnType<typeof userEvent.setup>;

async function signInWithGithub(user: User) {
  await user.click(await screen.findByRole('button', { name: /github pro/i }));
  expect(await screen.findByText(/verified with github pro/i)).toBeInTheDocument();
}

async function claim(user: User) {
  await user.type(screen.getByLabelText(/sepolia address or ens name/i), ADDRESS);
  await user.click(screen.getByRole('button', { name: /send me/i }));
}

describe('App', () => {
  it('renders all sections, the privacy disclosure included', () => {
    render(<App client={instantFaucet()} />);
    expect(screen.getByRole('navigation', { name: /main navigation/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /spouted from the deep/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /claim 1 sepolia eth/i })).toBeInTheDocument();
    for (const name of [/faucet at a glance/i, /activity/i, /recent claims/i, /rules and limits/i, /faq/i, /privacy: what we keep/i]) {
      expect(screen.getByRole('heading', { name })).toBeInTheDocument();
    }
    expect(screen.getByText(/never store a link between your github, x or ens account/i)).toBeInTheDocument();
    expect(screen.getByText(/this whole page is bestax-bulma/i)).toBeInTheDocument();
    expect(screen.getByRole('contentinfo')).toBeInTheDocument();
  });

  it('shows the live numbers from the faucet, read again after a claim', async () => {
    const user = userEvent.setup();
    const faucet = instantFaucet();
    const stats = vi.spyOn(faucet, 'stats');
    render(<App client={faucet} />);
    expect(await screen.findAllByText(/example data/i)).toHaveLength(3);
    expect(screen.getAllByRole('link', { name: /^etherscan$/i })).toHaveLength(20);
    expect(stats).toHaveBeenCalledTimes(1);
    await signInWithGithub(user);
    await claim(user);
    await waitFor(() => expect(stats).toHaveBeenCalledTimes(2));
  });

  it('says when it is in demo mode', () => {
    render(<App client={instantFaucet()} />);
    expect(screen.getByText(/demo mode/i)).toBeInTheDocument();
  });

  it('offers GitHub, X and ENS sign-in, and keeps the claim shut until then', async () => {
    render(<App client={instantFaucet()} />);
    expect(await screen.findByRole('button', { name: /github pro/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /x premium/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /ens name/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /send me/i })).toBeDisabled();
    expect(screen.getByLabelText(/sepolia address or ens name/i)).toBeDisabled();
  });

  it('refuses ENS subnames', async () => {
    const user = userEvent.setup();
    render(<App client={instantFaucet()} />);
    await user.click(await screen.findByRole('button', { name: /ens name/i }));
    await user.type(screen.getByLabelText(/your \.eth name/i), 'pod.whale.eth');
    await user.click(screen.getByRole('button', { name: /sign with my wallet/i }));
    expect(await screen.findByText(/subnames like pod\.whale\.eth don’t count/i)).toBeInTheDocument();

    await user.clear(screen.getByLabelText(/your \.eth name/i));
    await user.type(screen.getByLabelText(/your \.eth name/i), 'whale.eth');
    await user.click(screen.getByRole('button', { name: /sign with my wallet/i }));
    expect(await screen.findByText(/verified with ens name/i)).toBeInTheDocument();
    expect(screen.getByText(/send to a different address than the wallet/i)).toBeInTheDocument();
  });

  it('shows an error for a bad address and does not claim', async () => {
    const user = userEvent.setup();
    let called = false;
    render(<App client={instantFaucet(() => (called = true))} />);
    await signInWithGithub(user);
    await user.type(screen.getByLabelText(/sepolia address or ens name/i), '0x123');
    await user.click(screen.getByRole('button', { name: /send me/i }));
    expect(screen.getByText(/40 hex characters/i)).toBeInTheDocument();
    expect(called).toBe(false);
  });

  it('shows the built-with modal after the first claim, then a notification', async () => {
    const user = userEvent.setup();
    render(<App client={instantFaucet()} />);

    await signInWithGithub(user);
    await claim(user);
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText(/is on its way/i)).toBeInTheDocument();
    const site = within(dialog).getByRole('link', { name: /see bestax\.io/i });
    expect(site).toHaveAttribute('href', expect.stringContaining('utm_source=faucet'));
    expect(within(dialog).getByRole('link', { name: /star on github/i })).toHaveAttribute(
      'href',
      expect.stringContaining('github.com/allxsmith/bestax')
    );

    await user.click(within(dialog).getByRole('button', { name: 'Done' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();

    // A claim ends the session, so the next one needs a fresh sign-in.
    expect(await screen.findByRole('button', { name: /github pro/i })).toBeInTheDocument();
    await signInWithGithub(user);
    await claim(user);
    expect(await screen.findByText(/is on its way/i)).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it("asks people to send unused ETH back to the faucet wallet: on the page, after a claim and in the footer", async () => {
    const user = userEvent.setup();
    render(<App client={instantFaucet()} />);

    // The note under "Faucet at a glance", which the FAQ links to by its id.
    await waitFor(() =>
      expect(document.getElementById('send-back')).toHaveTextContent(/done testing\? send the rest back/i)
    );
    // Page note and footer both show the whole address, each with a copy button.
    // Page note and footer show it shortened, with the full address as the label.
    expect(await screen.findAllByLabelText(`Faucet address ${DEMO_FAUCET_ADDRESS}`)).toHaveLength(2);
    expect(screen.queryByText(DEMO_FAUCET_ADDRESS)).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /copy the faucet address/i })).toHaveLength(2);
    // Demo mode marks the address as made up, on the page and in the footer.
    expect(screen.getAllByText('Example address')).toHaveLength(2);
    // The FAQ answer is folded shut, so its link is hidden until opened.
    expect(screen.getByRole('link', { name: /done testing\? send the rest back/i, hidden: true })).toHaveAttribute(
      'href',
      '#send-back'
    );

    await signInWithGithub(user);
    await claim(user);
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText(/send any sepolia eth you don.t need back to the faucet/i)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: /copy the faucet address/i })).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: /view on etherscan/i })).toHaveAttribute(
      'href',
      `https://sepolia.etherscan.io/address/${DEMO_FAUCET_ADDRESS}`
    );
    await user.click(within(dialog).getByRole('button', { name: 'Done' }));

    await signInWithGithub(user);
    await claim(user);
    expect(await screen.findByText(/send what.s left back to/i)).toBeInTheDocument();
    // Page, footer and the later-claim note all mark the demo address.
    expect(screen.getAllByText('Example address')).toHaveLength(3);
  });
});
