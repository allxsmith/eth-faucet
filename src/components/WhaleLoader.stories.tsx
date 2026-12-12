import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { WhaleLoader } from './WhaleLoader';

/**
 * The cosmic whale bobbing and spouting ETH drops while the page waits. It
 * holds still for anyone who asks for reduced motion, and a bestax
 * StatusRegion reads its label out once.
 */
const meta = {
  title: 'Components/WhaleLoader',
  component: WhaleLoader,
  args: { label: 'Sending your ETH…' },
} satisfies Meta<typeof WhaleLoader>;

export default meta;
type Story = StoryObj<typeof meta>;

/** In a line of the claim card, while the payout goes out. */
export const Sending: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Sending your ETH…', { selector: '.whale-loader-label' })).toBeInTheDocument();
  },
};

/** While Cloudflare's human check works out of sight. */
export const CheckingHuman: Story = { args: { label: "Checking you're human…" } };

/** While the wallet signs and the worker checks the .eth name. */
export const CheckingEnsName: Story = { args: { label: 'Checking your .eth name…' } };

/** On the way to GitHub or X to sign in. */
export const LeavingForSignIn: Story = { args: { label: 'Taking you to GitHub…' } };

/** Standing on its own, centred, as in the claim pop-up. */
export const Medium: Story = { args: { size: 'medium', label: 'Waiting for the network…' } };

/** Inside a button, as the claim and sign-in buttons show it, so the page never moves. */
export const InButton: Story = {
  args: { size: 'inline' },
  render: args => (
    <button type="button" className="button is-primary is-fullwidth" disabled>
      <WhaleLoader {...args} />
    </button>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('button', { name: /sending your eth/i })).toBeDisabled();
  },
};

/** Decoration only, when other text already says what's happening. */
export const Decorative: Story = {
  args: { size: 'medium', label: undefined },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('.whale-loader-label')).toBeNull();
  },
};
