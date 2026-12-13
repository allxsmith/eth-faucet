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
  args: { trip: 'battle', origin: { x: 120, y: 80 } },
  argTypes: { trip: { control: 'inline-radio', options: ['battle', 'earth', 'moon'] } },
} satisfies Meta<typeof Looping>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Whales against alien warships at the gold star, on a loop. */
export const Battle: Story = {};

/** A cosmic whale swims past Earth. */
export const Earth: Story = { args: { trip: 'earth' } };

/** The fossil of a cosmic whale on the Moon. */
export const Moon: Story = { args: { trip: 'moon' } };
