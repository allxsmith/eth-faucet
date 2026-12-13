import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { SpaceTrip } from './SpaceTrip';

/** Replays the trip each time it ends, so the story keeps showing it. */
function Looping(props: Omit<Parameters<typeof SpaceTrip>[0], 'onDone'>) {
  const [round, setRound] = useState(0);
  return <SpaceTrip key={round} {...props} onDone={() => setRound(value => value + 1)} />;
}

const meta = {
  title: 'Easter eggs/SpaceTrip',
  component: Looping,
  args: { scene: 'battle' },
  argTypes: { scene: { control: 'inline-radio', options: ['battle', 'earth', 'moon', 'home'] } },
} satisfies Meta<typeof Looping>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Whales against alien warships at the gold star, on a loop. */
export const Battle: Story = {};

/** A cosmic whale swims past Earth. Tap the shimmering Moon (or Fly to the Moon by keyboard) to go on. */
export const Earth: Story = { args: { scene: 'earth' } };

/** The fossil of a cosmic whale on the Moon. */
export const Moon: Story = { args: { scene: 'moon' } };

/** Cetus Prime, the whales' home world, with its starbase and the whale city under the waves. */
export const HomeWorld: Story = { args: { scene: 'home' } };
