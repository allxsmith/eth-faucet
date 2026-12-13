import type { Meta, StoryObj } from '@storybook/react-vite';
import { STORY_FAUCET_ADDRESS } from '../stories/fakeFaucet';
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

/** A later claim: a quiet note, with the ask to send unused ETH back. */
export const AfterLaterClaim: Story = { args: { faucetAddress: STORY_FAUCET_ADDRESS } };

/** Before the faucet's address has loaded. */
export const WithoutFaucetAddress: Story = {};
