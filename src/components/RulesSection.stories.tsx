import type { Meta, StoryObj } from '@storybook/react-vite';
import { RulesSection } from './RulesSection';

const meta = {
  title: 'Sections/RulesSection',
  component: RulesSection,
} satisfies Meta<typeof RulesSection>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Light: Story = { globals: { theme: 'light' } };
