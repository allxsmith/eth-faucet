import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, waitFor, within } from 'storybook/test';
import type { ClaimResult } from '../api/faucet';
import {
  STORY_NEXT_CLAIM_AT,
  useFakeFaucet,
  returnedFromSignIn,
  type FakeFaucetOptions,
} from '../stories/fakeFaucet';
import { focusedElement, signInWithEns, submitClaim } from '../stories/play';
import { ClaimCard } from './ClaimCard';

interface ClaimCardStoryProps {
  /** How the fake faucet behind the card answers. */
  faucet: FakeFaucetOptions;
  onClaimed: (result: ClaimResult) => void;
}

/** The claim card with a fake faucet made fresh for each story. */
function ClaimCardStory({ faucet, onClaimed }: ClaimCardStoryProps) {
  return <ClaimCard client={useFakeFaucet(faucet)} onClaimed={onClaimed} />;
}

const meta = {
  title: 'Faucet/ClaimCard',
  component: ClaimCardStory,
  args: { faucet: {}, onClaimed: fn() },
  decorators: [
    Story => (
      <div style={{ maxWidth: 480 }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof ClaimCardStory>;

export default meta;
type Story = StoryObj<typeof meta>;

// Signed out and loading

/** Before anyone signs in: pick GitHub Pro, X Premium or a .eth name. */
export const SignedOut: Story = {};

/** The page with no backend set up: sign-in is pretend and no ETH is sent. */
export const DemoMode: Story = { args: { faucet: { isDemo: true, delayMs: 800 } } };

/** The status call hasn't answered yet, so no sign-in buttons show. */
export const StatusLoading: Story = { args: { faucet: { statusPending: true } } };

/** X stays hidden until its keys are set on the worker. */
export const WithoutX: Story = { args: { faucet: { providers: ['github', 'ens'] } } };

// Signed in

export const SignedInWithGitHub: Story = { args: { faucet: { signedIn: 'github' } } };

export const SignedInWithX: Story = { args: { faucet: { signedIn: 'x' } } };

/** ENS sign-in adds a tip to send somewhere other than the name's wallet. */
export const SignedInWithEns: Story = { args: { faucet: { signedIn: 'ens' } } };

// Back from GitHub or X (the worker puts ?auth=… on the address)

export const ReturnedVerified: Story = {
  args: { faucet: { signedIn: 'github' } },
  ...returnedFromSignIn({ auth: 'ok', provider: 'github' }),
};

export const ReturnedNotPaidGitHub: Story = {
  ...returnedFromSignIn({ auth: 'not-paid', provider: 'github' }),
};

export const ReturnedNotPaidX: Story = {
  ...returnedFromSignIn({ auth: 'not-paid', provider: 'x' }),
};

/**
 * The account claimed in the last 24 hours, so sign-in stops there. The
 * message takes focus, and on a phone the page scrolls to the card.
 */
export const ReturnedAlreadyClaimed: Story = {
  ...returnedFromSignIn({ auth: 'cooldown', provider: 'github', next: String(STORY_NEXT_CLAIM_AT) }),
  play: async ({ canvasElement }) => {
    const message = await within(canvasElement).findByText(/already claimed in the last 24 hours/i);
    await waitFor(() => expect(focusedElement()).toContainElement(message));
  },
};

/** Another account with the same verified email claimed in the last 24 hours. */
export const ReturnedEmailAlreadyClaimed: Story = {
  ...returnedFromSignIn({ auth: 'email-cooldown', provider: 'x', next: String(STORY_NEXT_CLAIM_AT) }),
};

/** A GitHub account with more verified emails than the once-a-day check can hold. */
export const ReturnedTooManyEmails: Story = {
  ...returnedFromSignIn({ auth: 'too-many-emails', provider: 'github' }),
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByText(/too many verified emails/i)).toBeInTheDocument();
  },
};

export const ReturnedSignInError: Story = {
  ...returnedFromSignIn({ auth: 'error', provider: 'x' }),
};

/** Too many sign-in tries in the last minute. */
export const ReturnedBusy: Story = {
  ...returnedFromSignIn({ auth: 'busy', provider: 'x' }),
};

/** Today's X limit is used up, for this visitor or for everyone. */
export const ReturnedDailyLimit: Story = {
  ...returnedFromSignIn({ auth: 'limit', provider: 'x' }),
};

/** This browser claimed in the last 24 hours, so sign-in stops before GitHub or X. */
export const ReturnedBrowserClaimed: Story = {
  ...returnedFromSignIn({ auth: 'browser', provider: 'x', next: String(STORY_NEXT_CLAIM_AT) }),
};

/** Sign-in from a cloud host, VPN or Tor. */
export const ReturnedFromBlockedNetwork: Story = {
  ...returnedFromSignIn({ auth: 'network', provider: 'x' }),
};

/** The GitHub or X account is younger than the minimum age. */
export const ReturnedAccountTooNew: Story = {
  ...returnedFromSignIn({ auth: 'too-new', provider: 'github' }),
};

/** The faucet wallet is out of ETH, so sign-in is paused. */
export const ReturnedFaucetEmpty: Story = {
  ...returnedFromSignIn({ auth: 'empty', provider: 'github' }),
};

// ENS sign-in

/** The wallet is asking the person to sign. */
export const EnsWaitingForWallet: Story = {
  args: { faucet: { ens: 'pending' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await signInWithEns(canvas, 'whale.eth');
    // The whale swims in the pressed button, so nothing on the card moves.
    await expect(canvas.getByRole('button', { name: /checking your \.eth name/i })).toBeDisabled();
  },
};

export const EnsSignedIn: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await signInWithEns(canvas, 'whale.eth');
    await expect(await canvas.findByText(/verified with ens name/i)).toBeInTheDocument();
  },
};

/** Subnames are free to make, so they don't count. */
export const EnsSubnameRefused: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await signInWithEns(canvas, 'pod.whale.eth');
    await expect(await canvas.findByRole('alert')).toHaveTextContent(/subnames/i);
  },
};

export const EnsNotOwner: Story = {
  args: { faucet: { ens: 'ens_not_owner' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await signInWithEns(canvas, 'whale.eth');
    await expect(await canvas.findByRole('alert')).toHaveTextContent(/does not own/i);
  },
};

export const EnsNoWallet: Story = {
  args: { faucet: { ens: 'no_wallet' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await signInWithEns(canvas, 'whale.eth');
    await expect(await canvas.findByRole('alert')).toHaveTextContent(/browser wallet/i);
  },
};

/** ENS's share of today's ETH is gone, so the wallet isn't asked to sign. */
export const EnsDailyShareUsed: Story = {
  args: { faucet: { ens: 'ens_daily_cap' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await signInWithEns(canvas, 'whale.eth');
    await expect(await canvas.findByRole('alert')).toHaveTextContent(/share of today/i);
  },
};

/** The wallet that signed already claimed in the last 24 hours, with another of its names. */
export const EnsWalletAlreadyClaimed: Story = {
  args: { faucet: { ens: 'ens_signer_cooldown' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await signInWithEns(canvas, 'orca.eth');
    await expect(await canvas.findByRole('alert')).toHaveTextContent(/wallet you signed with already claimed/i);
  },
};

export const EnsBusy: Story = {
  args: { faucet: { ens: 'ens_busy' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await signInWithEns(canvas, 'whale.eth');
    await expect(await canvas.findByRole('alert')).toHaveTextContent(/limit for today/i);
  },
};

export const TooManyTries: Story = {
  args: { faucet: { ens: 'rate_limited' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await signInWithEns(canvas, 'whale.eth');
    await expect(await canvas.findByRole('alert')).toHaveTextContent(/too many tries/i);
  },
};

// Claiming

export const InvalidAddress: Story = {
  args: { faucet: { signedIn: 'github' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await submitClaim(canvas, '0x1234');
    await expect(await canvas.findByText(/40 hex characters/i)).toBeInTheDocument();
  },
};

/** The claim is on its way: the whale swims in the claim button, so nothing moves. */
export const Sending: Story = {
  args: { faucet: { signedIn: 'github', claim: 'pending' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await submitClaim(canvas);
    await expect(await canvas.findByRole('button', { name: /sending your eth/i })).toBeDisabled();
  },
};

/** The payout went out. The page then shows the bestax pop-up or a note. */
export const ClaimSent: Story = {
  args: { faucet: { signedIn: 'github' } },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await submitClaim(canvas);
    await waitFor(() => expect(args.onClaimed).toHaveBeenCalled());
  },
};

export const AlreadyClaimedToday: Story = {
  args: { faucet: { signedIn: 'github', claim: 'cooldown' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await submitClaim(canvas);
    const alert = await canvas.findByRole('alert');
    await expect(alert).toHaveTextContent(/already claimed/i);
    // Same red text as before the bestax Paragraph swap.
    await expect(alert).toHaveClass('has-text-danger');
  },
};

export const DailyCapReached: Story = {
  args: { faucet: { signedIn: 'github', claim: 'daily_cap' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await submitClaim(canvas);
    await expect(await canvas.findByRole('alert')).toHaveTextContent(/daily limit/i);
  },
};

export const PayoutFailed: Story = {
  args: { faucet: { signedIn: 'x', claim: 'payout_failed' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await submitClaim(canvas);
    await expect(await canvas.findByRole('alert')).toHaveTextContent(/couldn.t send/i);
  },
};

export const RecipientNotFound: Story = {
  args: { faucet: { signedIn: 'ens', claim: 'bad_recipient' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await submitClaim(canvas, 'nobody-here.eth');
    await expect(await canvas.findByRole('alert')).toHaveTextContent(/didn.t resolve/i);
  },
};

export const SessionExpired: Story = {
  args: { faucet: { signedIn: 'github', claim: 'not_signed_in' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await submitClaim(canvas);
    await expect(await canvas.findByRole('alert')).toHaveTextContent(/sign in again/i);
  },
};

/** The send may have gone out, so the claim stays used. */
export const PayoutUnconfirmed: Story = {
  args: { faucet: { signedIn: 'github', claim: 'payout_unconfirmed' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await submitClaim(canvas);
    await expect(await canvas.findByRole('alert')).toHaveTextContent(/may have gone through/i);
  },
};

/** Two ENS sessions raced for the last of ENS's share. */
export const EnsClaimShareUsed: Story = {
  args: { faucet: { signedIn: 'ens', claim: 'ens_daily_cap' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await submitClaim(canvas);
    await expect(await canvas.findByRole('alert')).toHaveTextContent(/share of today/i);
  },
};

/** The faucet wallet is out of ETH, so claims are paused. */
export const FaucetEmpty: Story = {
  args: { faucet: { signedIn: 'github', claim: 'faucet_empty' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await submitClaim(canvas);
    await expect(await canvas.findByRole('alert')).toHaveTextContent(/out of Sepolia ETH/i);
  },
};

/** The faucet's kill switch is on: the card says so up front. */
export const Paused: Story = {
  args: { faucet: { paused: true } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(/paused for maintenance/i)).toBeInTheDocument();
  },
};

/** The address is a contract that needs more gas to receive ETH than a payout allows. */
export const RecipientNeedsTooMuchGas: Story = {
  args: { faucet: { signedIn: 'github', claim: 'recipient_needs_too_much_gas' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await submitClaim(canvas);
    await expect(await canvas.findByRole('alert')).toHaveTextContent(/regular wallet address/i);
  },
};

/** Sepolia fees are above the faucet's ceiling, so payouts wait. */
export const NetworkFeesHigh: Story = {
  args: { faucet: { signedIn: 'github', claim: 'network_fees_high' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await submitClaim(canvas);
    await expect(await canvas.findByRole('alert')).toHaveTextContent(/fees are unusually high/i);
  },
};

/** That wallet was already paid today, through any account. */
export const WalletPaidToday: Story = {
  args: { faucet: { signedIn: 'x', claim: 'wallet_cooldown' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await submitClaim(canvas);
    await expect(await canvas.findByRole('alert')).toHaveTextContent(/wallet already got ETH/i);
  },
};

/** Another GitHub or X account with the same verified email claimed in the last 24 hours. */
export const EmailClaimedToday: Story = {
  args: { faucet: { signedIn: 'x', claim: 'email_cooldown' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await submitClaim(canvas);
    await expect(await canvas.findByRole('alert')).toHaveTextContent(/same email already claimed/i);
  },
};

/** Two ENS sign-ins from one wallet were open, and the other name claimed first. */
export const EnsWalletClaimedToday: Story = {
  args: { faucet: { signedIn: 'ens', claim: 'ens_signer_cooldown' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await submitClaim(canvas);
    await expect(await canvas.findByRole('alert')).toHaveTextContent(/however many names it owns/i);
  },
};

/** This browser claimed in the last 24 hours. */
export const BrowserClaimedToday: Story = {
  args: { faucet: { signedIn: 'ens', claim: 'browser_cooldown' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await submitClaim(canvas);
    await expect(await canvas.findByRole('alert')).toHaveTextContent(/browser already claimed/i);
  },
};

/** Today's ENS name lookups are used up; a 0x address still works. */
export const NameLookupsUsed: Story = {
  args: { faucet: { signedIn: 'github', claim: 'name_lookup_busy' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await submitClaim(canvas, 'whale.eth');
    await expect(await canvas.findByRole('alert')).toHaveTextContent(/paste the 0x address/i);
  },
};

/** The claim comes from a cloud host, VPN or Tor. */
export const BlockedNetwork: Story = {
  args: { faucet: { signedIn: 'github', claim: 'network_blocked' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await submitClaim(canvas);
    await expect(await canvas.findByRole('alert')).toHaveTextContent(/VPNs, Tor and cloud servers/i);
  },
};

/**
 * The receiving wallet holds no ETH on mainnet. Only when
 * MIN_MAINNET_BALANCE_ETH is on (off for now).
 */
export const WalletNeedsMainnetEth: Story = {
  args: { faucet: { signedIn: 'x', claim: 'wallet_needs_mainnet_eth' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await submitClaim(canvas);
    await expect(await canvas.findByRole('alert')).toHaveTextContent(/at least 0\.001 ETH on Ethereum mainnet/i);
  },
};

/** The human check is switched on but its keys aren't set yet. */
export const HumanCheckNotSetUp: Story = {
  args: { faucet: { signedIn: 'github', claim: 'human_check_not_set_up' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await submitClaim(canvas);
    await expect(await canvas.findByRole('alert')).toHaveTextContent(/human check is being set up/i);
  },
};
