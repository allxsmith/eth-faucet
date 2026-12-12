import type { Meta, StoryObj } from '@storybook/react-vite';
import { RecentClaims } from './RecentClaims';

const meta = {
  title: 'Sections/RecentClaims',
  component: RecentClaims,
} satisfies Meta<typeof RecentClaims>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The last 20 payouts (placeholder rows until the backend serves real ones). */
export const WithClaims: Story = {};

/** A fresh faucet with no payouts yet. */
export const Empty: Story = { args: { claims: [] } };

export const Mobile: Story = { globals: { viewport: { value: 'iphonex', isRotated: false } } };
