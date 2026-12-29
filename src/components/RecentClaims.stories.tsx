import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { STORY_NOW, storyStatsState } from '../stories/fakeFaucet';
import { RecentClaims } from './RecentClaims';

const meta = {
  title: 'Sections/RecentClaims',
  component: RecentClaims,
  args: { stats: storyStatsState('ready'), now: STORY_NOW },
} satisfies Meta<typeof RecentClaims>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The last 20 payouts, as the chain shows them, with the credit Etherscan asks for. */
export const WithClaims: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('link', { name: 'Powered by Etherscan.io APIs' })).toBeInTheDocument();
  },
};

export const WithClaimsLight: Story = { globals: { theme: 'light' } };

export const Loading: Story = { args: { stats: storyStatsState('pending') } };

/** A fresh faucet with no payouts yet. */
export const Empty: Story = { args: { stats: storyStatsState('empty') } };

/** The explorer didn't answer: the section says so and links the wallet on Etherscan. */
export const ExplorerUnavailable: Story = {
  args: { stats: storyStatsState('partial') },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('status')).toHaveTextContent(/couldn.t load/i);
    await expect(canvas.getByRole('link', { name: /see them on etherscan/i })).toBeInTheDocument();
  },
};

export const LoadFailed: Story = { args: { stats: storyStatsState('error') } };

export const Mobile: Story = { globals: { viewport: { value: 'iphonex', isRotated: false } } };

/** A 320px phone: the table scrolls sideways, each row stays on one line. */
export const SmallPhone: Story = { globals: { viewport: { value: 'iphone5', isRotated: false } } };
