import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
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

/**
 * About 375px wide: the whale stacks above the claim card, which stays hidden
 * (a bestax Reveal) until it comes into view. A "Claim 2.5 Sepolia ETH" button
 * under the blurb takes people down to it; scrolling there reveals it too.
 * Once revealed it stays, and the button fades out. From the tablet width up
 * there's no button and the card shows beside the headline as before.
 */
export const Mobile: Story = { globals: { viewport: { value: 'iphonex', isRotated: false } } };

/**
 * The smallest phones, 320px wide. Below laptop width the three hidden stars
 * (gold, blue and teal) sit in the open sky above the headline as 44px tap
 * targets, so they show as soon as the page opens and are easy to tap.
 */
export const SmallPhone: Story = { globals: { viewport: { value: 'iphone5', isRotated: false } } };

/** A large phone, 430px wide: the same three stars in the sky above the headline. */
export const LargePhone: Story = { globals: { viewport: { value: 'iphone14promax', isRotated: false } } };

/** A phone on its side (932 by 430): the tablet layout, with the stars spread through the sky above the headline. */
export const PhoneLandscape: Story = { globals: { viewport: { value: 'iphone14promax', isRotated: true } } };

/** An iPad in portrait (768px): still the phone layout, stars above the headline. */
export const TabletPortrait: Story = { globals: { viewport: { value: 'ipad', isRotated: false } } };

/** An 11-inch iPad in portrait (834px): card beside the headline, stars in the tall sky above it. */
export const TabletWide: Story = { globals: { viewport: { value: 'ipad11p', isRotated: false } } };

/**
 * On a phone, tapping the hero's button glides down to the claim card, which
 * fades up into view, focuses its heading, and the button goes.
 */
export const MobileJumpToClaim: Story = {
  globals: { viewport: { value: 'iphonex', isRotated: false } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('link', { name: /claim 2\.5 sepolia eth/i }));
    await waitFor(() => expect(canvas.getByRole('heading', { name: /claim 2\.5 sepolia eth/i })).toHaveFocus());
    await waitFor(() => expect(canvasElement.querySelector('#claim-reveal')).toHaveClass('is-revealed'));
    await waitFor(() => expect(canvas.getByRole('link', { name: /claim 2\.5 sepolia eth/i })).toHaveClass('is-spent'));
  },
};
