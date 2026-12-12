import type { Meta, StoryObj } from '@storybook/react-vite';
import { ClaimNotification } from './ClaimNotification';

const meta = {
  title: 'Faucet/ClaimNotification',
  component: ClaimNotification,
  args: {
    claim: { txHash: `0x${'ab'.repeat(32)}`, amountEth: 1 },
    onClose: () => {},
  },
} satisfies Meta<typeof ClaimNotification>;

export default meta;
type Story = StoryObj<typeof meta>;

export const AfterLaterClaim: Story = {};
