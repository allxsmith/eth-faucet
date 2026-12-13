import type { Meta, StoryObj } from '@storybook/react-vite';
import SpaceScene from './SpaceScenes';

const meta = {
  title: 'Easter eggs/SpaceScene',
  component: SpaceScene,
  args: { trip: 'battle' },
  decorators: [
    Story => (
      <div style={{ background: '#03050f', height: '28rem' }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof SpaceScene>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The battle art on its own, animating once. */
export const Battle: Story = {};

/** Earth, with its spinning lands, a passing whale, and a glint on the Moon that hints it can be tapped. */
export const Earth: Story = { args: { trip: 'earth' } };

/** The Moon: the cosmic whale fossil, and a burnt-out raider marked XRP on the horizon. */
export const Moon: Story = { args: { trip: 'moon' } };

/** Cetus Prime: the starbase with its Ether diamonds, coral trees on the planet's curve, the whale city under the waves, and whales flying round. */
export const HomeWorld: Story = { args: { trip: 'home' } };
