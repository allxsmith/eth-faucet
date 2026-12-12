import type { Meta, StoryObj } from '@storybook/react-vite';
import { CosmicWhale, WhaleMark } from './CosmicWhale';

const meta = {
  title: 'Brand/CosmicWhale',
  component: CosmicWhale,
  args: { className: 'cosmic-whale' },
} satisfies Meta<typeof CosmicWhale>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The hero art: a whale made of night sky spouting Sepolia ETH. */
export const Whale: Story = {};

/** The small mark used in the navbar and as the favicon. */
export const Mark: Story = {
  render: () => (
    <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
      <WhaleMark size={16} />
      <WhaleMark />
      <WhaleMark size={64} />
    </div>
  ),
};
