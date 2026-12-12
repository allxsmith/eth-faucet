import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import type { ClaimResult } from '../api/faucet';
import { useFakeFaucet, type FakeFaucetOptions } from '../stories/fakeFaucet';
import { ClaimCard } from './ClaimCard';
import { HeroSection } from './HeroSection';

/** The hero with the claim card inside it, as on the page. */
function HeroStory({
  faucet,
  onClaimed,
}: {
  faucet: FakeFaucetOptions;
  onClaimed: (result: ClaimResult) => void;
}) {
  return (
    <HeroSection>
      <ClaimCard client={useFakeFaucet(faucet)} onClaimed={onClaimed} />
    </HeroSection>
  );
}

const meta = {
  title: 'Sections/HeroSection',
  component: HeroStory,
  args: { faucet: {}, onClaimed: fn() },
} satisfies Meta<typeof HeroStory>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SignedOut: Story = {};

export const SignedIn: Story = { args: { faucet: { signedIn: 'github' } } };

export const Light: Story = { globals: { theme: 'light' } };

/** About 375px wide: the whale stacks above the claim card. */
export const Mobile: Story = { globals: { viewport: { value: 'iphonex', isRotated: false } } };
