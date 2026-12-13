import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, screen, waitFor, within } from 'storybook/test';
import App from './App';
import { PITCH_STORAGE_KEY } from './lib/pitch';
import { useFakeFaucet, returnedFromSignIn, type FakeFaucetOptions } from './stories/fakeFaucet';
import { focusedElement, signInWithEns, submitClaim } from './stories/play';

/** The whole page, with a fake faucet made fresh for each story. */
function FaucetPage({ faucet }: { faucet: FakeFaucetOptions }) {
  return <App client={useFakeFaucet(faucet)} />;
}

/** Whether this browser has already seen the "built with bestax" pop-up. */
function pitchSeen(seen: boolean) {
  return () => {
    if (seen) localStorage.setItem(PITCH_STORAGE_KEY, '1');
    else localStorage.removeItem(PITCH_STORAGE_KEY);
    return () => localStorage.removeItem(PITCH_STORAGE_KEY);
  };
}

const meta = {
  title: 'Pages/Faucet',
  component: FaucetPage,
  args: { faucet: {} },
  // App brings its own theme, so the preview's wrapper steps aside. Keying
  // on the toolbar's theme remounts the page when it changes.
  parameters: { fullPage: true },
  render: (args, { globals }) => <FaucetPage key={String(globals.theme)} {...args} />,
  beforeEach: pitchSeen(false),
} satisfies Meta<typeof FaucetPage>;

export default meta;
type Story = StoryObj<typeof meta>;

// The page as people first see it

export const SignedOut: Story = {};

export const SignedOutLight: Story = { globals: { theme: 'light' } };

/** With no backend set up the page runs in demo mode and sends no ETH. */
export const DemoMode: Story = { args: { faucet: { isDemo: true, delayMs: 800 } } };

export const Mobile: Story = { globals: { viewport: { value: 'iphonex', isRotated: false } } };

/** Before the live numbers answer: the stats, charts and table show as loading. */
export const LiveNumbersLoading: Story = { args: { faucet: { stats: 'pending' } } };

/** The live numbers couldn't load: each section says so, and the claim still works. */
export const LiveNumbersUnavailable: Story = {
  args: { faucet: { stats: 'error' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findAllByText(/couldn.t load/i)).toHaveLength(3);
  },
};

/** A new faucet: nothing claimed yet. */
export const NoClaimsYet: Story = { args: { faucet: { stats: 'empty' } } };

// Signed in

export const SignedInWithGitHub: Story = { args: { faucet: { signedIn: 'github' } } };

export const SignedInWithX: Story = { args: { faucet: { signedIn: 'x' } } };

export const SignedInWithEns: Story = { args: { faucet: { signedIn: 'ens' } } };

/** Back from GitHub with a paid plan: the card says so and asks for an address. */
export const ReturnedFromGitHub: Story = {
  args: { faucet: { signedIn: 'github' } },
  ...returnedFromSignIn({ auth: 'ok', provider: 'github' }),
};

const phone = { viewport: { value: 'iphonex', isRotated: false } };

/** The sign-in message takes focus once the card has scrolled into view. */
async function noticeFocused(canvasElement: HTMLElement, text: RegExp) {
  const message = await within(canvasElement).findByText(text);
  await waitFor(() => expect(focusedElement()).toContainElement(message));
}

/**
 * Back from GitHub on a phone: the page opens at the claim card, a screen
 * down under the hero, not at the top.
 */
export const ReturnedFromGitHubOnPhone: Story = {
  args: { faucet: { signedIn: 'github' } },
  globals: phone,
  ...returnedFromSignIn({ auth: 'ok', provider: 'github' }),
  play: ({ canvasElement }) => noticeFocused(canvasElement, /verified with your github pro account/i),
};

/** GitHub turned the claim down (claimed in the last 24 hours): the card and its message are in view. */
export const ReturnedAlreadyClaimedOnPhone: Story = {
  globals: phone,
  ...returnedFromSignIn({ auth: 'cooldown', provider: 'github' }),
  play: ({ canvasElement }) => noticeFocused(canvasElement, /already claimed in the last 24 hours/i),
};

/** A failed ENS sign-in on a phone: the message under the form scrolls into view. */
export const EnsSignInRefusedOnPhone: Story = {
  args: { faucet: { ens: 'rate_limited' } },
  globals: phone,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await signInWithEns(canvas, 'whale.eth');
    await expect(await canvas.findByRole('alert')).toHaveTextContent(/too many tries/i);
  },
};

// Claims

export const Sending: Story = {
  args: { faucet: { signedIn: 'github', claim: 'pending' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await submitClaim(canvas);
    await expect(await canvas.findByRole('button', { name: /sending your eth/i })).toBeDisabled();
  },
};

/** A browser's first claim ends with the "built with bestax" pop-up. */
export const FirstClaim: Story = {
  args: { faucet: { signedIn: 'github' } },
  play: async ({ canvasElement }) => {
    await submitClaim(within(canvasElement));
    // The pop-up may sit outside the story's own element.
    await expect(await screen.findByText(/is on its way/i)).toBeInTheDocument();
    await expect(screen.getByRole('link', { name: /star on github/i })).toBeInTheDocument();
  },
};

/** Later claims get a quieter note under the card instead. */
export const LaterClaim: Story = {
  args: { faucet: { signedIn: 'x' } },
  beforeEach: pitchSeen(true),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await submitClaim(canvas);
    await expect(await canvas.findByText(/is on its way/i)).toBeInTheDocument();
  },
};

export const AlreadyClaimedToday: Story = {
  args: { faucet: { signedIn: 'github', claim: 'cooldown' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await submitClaim(canvas);
    await expect(await canvas.findByRole('alert')).toHaveTextContent(/already claimed/i);
  },
};

export const DailyCapReached: Story = {
  args: { faucet: { signedIn: 'ens', claim: 'daily_cap' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await submitClaim(canvas);
    await expect(await canvas.findByRole('alert')).toHaveTextContent(/daily limit/i);
  },
};

export const PayoutFailed: Story = {
  args: { faucet: { signedIn: 'github', claim: 'payout_failed' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await submitClaim(canvas);
    await expect(await canvas.findByRole('alert')).toHaveTextContent(/couldn.t send/i);
  },
};
