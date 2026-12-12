import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { storyStatsState } from '../stories/fakeFaucet';
import { ActivitySection } from './ActivitySection';

const meta = {
  title: 'Sections/ActivitySection',
  component: ActivitySection,
  args: { stats: storyStatsState('ready') },
} satisfies Meta<typeof ActivitySection>;

export default meta;
type Story = StoryObj<typeof meta>;

/** ETH sent per day over the last 30 days, from /api/stats. */
export const EthPerDay: Story = {};

export const ClaimsByHour: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // The click handler sits on the link inside the tab, so press its text.
    await userEvent.click(canvas.getByText('Claims by hour'));
    await expect(await canvas.findByRole('tab', { name: /claims by hour/i, selected: true })).toBeInTheDocument();
  },
};

export const Loading: Story = { args: { stats: storyStatsState('pending') } };

/** A new faucet with no payouts in the last 30 days. */
export const NoPayoutsYet: Story = {
  args: { stats: storyStatsState('empty') },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(/no payouts in the last 30 days/i)).toBeInTheDocument();
  },
};

export const LoadFailed: Story = { args: { stats: storyStatsState('error') } };

export const DemoMode: Story = { args: { stats: storyStatsState('ready', true) } };
