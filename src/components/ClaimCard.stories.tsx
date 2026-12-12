import type { Meta, StoryObj } from '@storybook/react-vite';
import { createDemoFaucet, FaucetError, type FaucetClient } from '../api/faucet';
import { ClaimCard } from './ClaimCard';

/** A demo client that starts signed in, so the address step shows. */
function signedInClient(): FaucetClient {
  const demo = createDemoFaucet(800);
  void demo.startSignIn('github');
  return demo;
}

/** A client whose claim always hits the daily cap, to show the error state. */
function cappedClient(): FaucetClient {
  const demo = signedInClient();
  return {
    ...demo,
    claim: async () => {
      throw new FaucetError('daily_cap', 'The faucet has sent its daily limit. Please try again later.');
    },
  };
}

const meta = {
  title: 'Faucet/ClaimCard',
  component: ClaimCard,
  args: { onClaimed: () => {} },
} satisfies Meta<typeof ClaimCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SignedOut: Story = { args: { client: createDemoFaucet() } };

export const SignedIn: Story = { args: { client: signedInClient() } };

export const DailyCapReached: Story = { args: { client: cappedClient() } };
