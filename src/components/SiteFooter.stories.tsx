import type { Meta, StoryObj } from '@storybook/react-vite';
import { STORY_ADDRESS } from '../stories/fakeFaucet';
import { SiteFooter } from './SiteFooter';

const meta = {
  title: 'Sections/SiteFooter',
  component: SiteFooter,
} satisfies Meta<typeof SiteFooter>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Before the vault exists there is no address to send ETH back to. */
export const NoDonateAddress: Story = {};

export const WithDonateAddress: Story = { args: { donateAddress: STORY_ADDRESS } };

export const Light: Story = { args: { donateAddress: STORY_ADDRESS }, globals: { theme: 'light' } };
