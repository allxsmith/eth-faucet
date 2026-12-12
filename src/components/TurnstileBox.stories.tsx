import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { TurnstileBox } from './TurnstileBox';

/**
 * Cloudflare's human check on the claim card. These stories use Cloudflare's
 * public test site key, which always passes and never charges or tracks.
 */
const meta = {
  title: 'Components/TurnstileBox',
  component: TurnstileBox,
  args: { siteKey: '1x00000000000000000000AA', onToken: fn(), resetKey: 0 },
} satisfies Meta<typeof TurnstileBox>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The check as it shows above the claim button. */
export const Default: Story = {};
