import type { Decorator, Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import type { Provider } from '../api/faucet';
import { useFakeFaucet, type FakeFaucetOptions } from '../stories/fakeFaucet';
import { SignInPanel } from './SignInPanel';

interface SignInPanelStoryProps {
  /** How the fake faucet behind the panel answers. */
  faucet: FakeFaucetOptions;
  providers: Provider[];
  signedIn: Provider | null;
  siteKey?: string | null;
  onChange: () => void;
  onError: (message: string) => void;
}

/** The panel with a fake faucet made fresh for each story. */
function SignInPanelStory({ faucet, ...props }: SignInPanelStoryProps) {
  return <SignInPanel client={useFakeFaucet(faucet)} {...props} />;
}

const meta = {
  title: 'Faucet/SignInPanel',
  component: SignInPanelStory,
  args: {
    faucet: {},
    providers: ['github', 'x', 'ens'],
    signedIn: null,
    onChange: fn(),
    onError: fn(),
  },
} satisfies Meta<typeof SignInPanelStory>;

export default meta;
type Story = StoryObj<typeof meta>;

export const AllProviders: Story = {};

/** X stays hidden until its keys are set on the worker. */
export const WithoutX: Story = { args: { providers: ['github', 'ens'] } };

export const OnlyEns: Story = { args: { providers: ['ens'] } };

export const SignedInWithGitHub: Story = { args: { signedIn: 'github' } };

export const SignedInWithX: Story = { args: { signedIn: 'x' } };

export const SignedInWithEns: Story = { args: { signedIn: 'ens' } };

/** Pressing "ENS name" opens the form for the .eth name. */
export const EnsFormOpen: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: /ens name/i }));
    await expect(canvas.getByLabelText(/your \.eth name/i)).toBeInTheDocument();
  },
};

/** Waiting for the wallet to sign: every button is held. */
export const EnsWaitingForWallet: Story = {
  args: { faucet: { ens: 'pending' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: /ens name/i }));
    await userEvent.type(canvas.getByLabelText(/your \.eth name/i), 'whale.eth');
    await userEvent.click(canvas.getByRole('button', { name: /sign with my wallet/i }));
    await expect(canvas.getByRole('button', { name: /github pro/i })).toBeDisabled();
    await expect(canvas.getByRole('button', { name: /checking your \.eth name/i })).toBeDisabled();
  },
};

/**
 * With a human check: X and ENS wait for Cloudflare Turnstile (here its public
 * test key, which always passes), GitHub doesn't.
 */
export const WithHumanCheck: Story = {
  args: { siteKey: '1x00000000000000000000AA' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('button', { name: /github pro/i })).toBeEnabled();
  },
};

/** Holds the panel at a set width, about as wide as the claim card's inside. */
function atWidth(width: string): Decorator {
  return Story => (
    <div style={{ maxWidth: width }}>
      <Story />
    </div>
  );
}

/**
 * Narrow card (phones, and the card beside the hero at 768 to 1407px): the
 * buttons stack at full width, never two and one.
 */
export const NarrowCard: Story = { decorators: [atWidth('18rem')] };

/** Just under the 28rem the row needs: still a clean stack. */
export const MediumCard: Story = { decorators: [atWidth('26rem')] };

/** Wide card (big screens, phones turned sideways): one row of equal buttons. */
export const WideCard: Story = { decorators: [atWidth('32rem')] };

/** Without X the two buttons share the row in halves. */
export const WideCardWithoutX: Story = { args: { providers: ['github', 'ens'] }, decorators: [atWidth('32rem')] };

/** A 320px phone. */
export const SmallPhone: Story = { globals: { viewport: { value: 'iphone5', isRotated: false } } };
