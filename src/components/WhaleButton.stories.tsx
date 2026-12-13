import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { WhaleButton } from './WhaleButton';

const meta = {
  title: 'Brand/WhaleButton',
  component: WhaleButton,
  decorators: [
    Story => (
      <div className="cosmic-hero" style={{ padding: '6rem 1.5rem 1.5rem' }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof WhaleButton>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Hover or focus the whale to see it glow and twinkle; click for a trick. */
export const Whale: Story = {};

/** The first trick: a shower of drops from the blowhole. */
export const Spout: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const whale = canvas.getByRole('button', { name: /make the whale do a trick/i });
    await userEvent.click(whale);
    await expect(whale).toHaveAttribute('data-trick', 'spout');
  },
};

/** The second trick, a somersault. */
export const Somersault: Story = {
  args: { firstTrick: 1 },
  play: async ({ canvasElement }) => {
    const whale = within(canvasElement).getByRole('button', { name: /make the whale/i });
    await userEvent.click(whale);
    await expect(whale).toHaveAttribute('data-trick', 'flip');
  },
};

/** The third trick: the whale breaches and splashes back down. */
export const Breach: Story = {
  args: { firstTrick: 2 },
  play: async ({ canvasElement }) => {
    const whale = within(canvasElement).getByRole('button', { name: /make the whale/i });
    await userEvent.click(whale);
    await expect(whale).toHaveAttribute('data-trick', 'breach');
  },
};
