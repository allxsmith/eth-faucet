import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { storyStatsState } from '../stories/fakeFaucet';
import { StatsSection } from './StatsSection';

const meta = {
  title: 'Sections/StatsSection',
  component: StatsSection,
  args: { stats: storyStatsState('ready') },
} satisfies Meta<typeof StatsSection>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Live numbers from /api/stats, with the faucet wallet linked on Etherscan. */
export const Live: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('link', { name: /faucet wallet on etherscan/i })).toBeInTheDocument();
  },
};

/** Before /api/stats answers. */
export const Loading: Story = { args: { stats: storyStatsState('pending') } };

/** A new faucet: nothing claimed yet, the whole cap left. */
export const NothingClaimedYet: Story = { args: { stats: storyStatsState('empty') } };

/** The RPC didn't answer, so the balance is unavailable; the counts still show. */
export const BalanceUnavailable: Story = {
  args: { stats: storyStatsState('partial') },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText('Unavailable')).toBeInTheDocument();
  },
};

export const LoadFailed: Story = {
  args: { stats: storyStatsState('error') },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('status')).toHaveTextContent(/couldn.t load/i);
  },
};

/** Demo mode (no backend, as on PR previews): made-up numbers, tagged as such. */
export const DemoMode: Story = { args: { stats: storyStatsState('ready', true) } };

export const Mobile: Story = { globals: { viewport: { value: 'iphonex', isRotated: false } } };
