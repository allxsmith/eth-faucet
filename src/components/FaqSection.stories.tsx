import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { FaqSection } from './FaqSection';

const meta = {
  title: 'Sections/FaqSection',
  component: FaqSection,
} satisfies Meta<typeof FaqSection>;

export default meta;
type Story = StoryObj<typeof meta>;

export const AllClosed: Story = {};

/** One question opened, showing its answer. */
export const QuestionOpen: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByText(/why do i need a paid account/i));
    await expect(await canvas.findByText(/free accounts cost nothing/i)).toBeVisible();
  },
};
