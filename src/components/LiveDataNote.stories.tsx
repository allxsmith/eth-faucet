import type { Meta, StoryObj } from '@storybook/react-vite';
import { SectionHeading, StatsUnavailable } from './LiveDataNote';

const meta = {
  title: 'Sections/LiveDataNote',
  component: SectionHeading,
  args: { children: 'Faucet at a glance' },
} satisfies Meta<typeof SectionHeading>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A live-data section's title. */
export const Heading: Story = {};

/** In demo mode the title says the numbers are made up. */
export const DemoHeading: Story = { args: { isDemo: true } };

/** What a section shows when its numbers couldn't load. */
export const Unavailable: Story = { render: () => <StatsUnavailable /> };
