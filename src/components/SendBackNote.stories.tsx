import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { STORY_FAUCET_ADDRESS } from '../stories/fakeFaucet';
import { SendBackNote } from './SendBackNote';

const meta = {
  title: 'Faucet/SendBackNote',
  component: SendBackNote,
  args: { address: STORY_FAUCET_ADDRESS },
} satisfies Meta<typeof SendBackNote>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Under "Faucet at a glance": the ask, the whole address, copy and Etherscan. */
export const OnThePage: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByLabelText(`Faucet address ${STORY_FAUCET_ADDRESS}`)).toHaveTextContent('0xFa0C…ffee');
    await expect(canvas.getByRole('button', { name: /copy the faucet address/i })).toBeInTheDocument();
  },
};

/** The short form in the success pop-up. */
export const Compact: Story = { args: { compact: true } };

/** Demo mode (PR previews): the address is made up and says so. */
export const DemoAddress: Story = {
  args: { isDemo: true },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText('Example address')).toBeInTheDocument();
  },
};

export const Light: Story = { globals: { theme: 'light' } };
