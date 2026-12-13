import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, screen, userEvent, within } from 'storybook/test';
import { HeroStars } from './HeroStars';

const meta = {
  title: 'Easter eggs/HeroStars',
  component: HeroStars,
  decorators: [
    Story => (
      <div className="cosmic-hero" style={{ height: '22rem' }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof HeroStars>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The three hidden stars, in the corners of a hero-sized sky. Click one. */
export const Stars: Story = {};

/** The gold star opens the battle; it zooms back by itself, or press Escape. */
export const OpenTheGoldStar: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: /gold star/i }));
    // The trip renders on document.body, over the whole page.
    await expect(screen.getByRole('dialog', { name: /battle/i })).toBeInTheDocument();
  },
};
