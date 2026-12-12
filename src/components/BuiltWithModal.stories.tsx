import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, screen } from 'storybook/test';
import { BuiltWithModal } from './BuiltWithModal';

const meta = {
  title: 'Faucet/BuiltWithModal',
  component: BuiltWithModal,
  args: {
    claim: { txHash: `0x${'cd'.repeat(32)}`, amountEth: 1 },
    onClose: fn(),
  },
} satisfies Meta<typeof BuiltWithModal>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The transaction is still pending: the whale swims and the pill says Sending. */
export const Pending: Story = {
  args: { confirmAfterMs: 60 * 60 * 1000 },
  play: async () => {
    await expect(await screen.findByText('Sending…')).toBeInTheDocument();
    const mark = document.querySelector('.claim-dialog-mark');
    await expect(mark).not.toHaveClass('is-confirmed');
  },
};

/**
 * Confirmed: a bestax Dialog holding an EmptyState (check, amount, status
 * pill), one transaction line (the short hash links to Etherscan, an
 * icon-only copy button), a quiet bestax credit under a divider, and Done.
 */
export const Confirmed: Story = {
  args: { confirmAfterMs: 0 },
  play: async () => {
    const dialog = await screen.findByRole('alertdialog', { name: '1 Sepolia ETH' });
    await expect(dialog).toHaveAccessibleDescription('is on its way to your wallet');
    await expect(await screen.findByText('Confirmed')).toBeInTheDocument();
    // The check fades in where the whale swam, in the same fixed box.
    await expect(document.querySelector('.claim-dialog-mark')).toHaveClass('is-confirmed');
    await expect(screen.getByRole('link', { name: /transaction 0x.* on etherscan/i })).toHaveAttribute(
      'href',
      expect.stringContaining('sepolia.etherscan.io/tx/0x')
    );
    await expect(screen.getByRole('button', { name: /copy transaction hash/i })).toBeInTheDocument();
    await expect(screen.getByRole('link', { name: /see bestax\.io/i })).toBeInTheDocument();
    await expect(screen.getByRole('link', { name: /star on github/i })).toBeInTheDocument();
    await expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument();
  },
};
