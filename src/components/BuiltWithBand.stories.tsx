import type { Meta, StoryObj } from '@storybook/react-vite';
import { BuiltWithBand } from './BuiltWithBand';

const meta = {
  title: 'Sections/BuiltWithBand',
  component: BuiltWithBand,
} satisfies Meta<typeof BuiltWithBand>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Light: Story = { globals: { theme: 'light' } };
