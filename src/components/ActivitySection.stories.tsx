import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { ActivitySection } from './ActivitySection';

const meta = {
  title: 'Sections/ActivitySection',
  component: ActivitySection,
} satisfies Meta<typeof ActivitySection>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Placeholder data from src/data/placeholder.ts until the backend serves real numbers. */
export const EthPerDay: Story = {};

export const ClaimsByHour: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // The click handler sits on the link inside the tab, so press its text.
    await userEvent.click(canvas.getByText('Claims by hour'));
    await expect(await canvas.findByRole('tab', { name: /claims by hour/i, selected: true })).toBeInTheDocument();
  },
};
