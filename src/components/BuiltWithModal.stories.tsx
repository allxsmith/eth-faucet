import type { Meta, StoryObj } from '@storybook/react-vite';
import { BuiltWithModal } from './BuiltWithModal';

const meta = {
  title: 'Faucet/BuiltWithModal',
  component: BuiltWithModal,
  args: {
    claim: { txHash: `0x${'cd'.repeat(32)}`, amountEth: 1 },
    onClose: () => {},
  },
} satisfies Meta<typeof BuiltWithModal>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The transaction is still pending: the loader shows. */
export const Pending: Story = { args: { confirmAfterMs: 60 * 60 * 1000 } };

export const Confirmed: Story = { args: { confirmAfterMs: 0 } };
