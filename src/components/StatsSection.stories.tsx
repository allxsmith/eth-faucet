import type { Meta, StoryObj } from '@storybook/react-vite';
import { StatsSection } from './StatsSection';

const meta = {
  title: 'Sections/StatsSection',
  component: StatsSection,
} satisfies Meta<typeof StatsSection>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Placeholder numbers from src/data/placeholder.ts until the backend serves real ones. */
export const Placeholder: Story = {};
