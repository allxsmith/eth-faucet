import type { Meta, StoryObj } from '@storybook/react-vite';
import { PrivacySection } from './PrivacySection';

const meta = {
  title: 'Sections/PrivacySection',
  component: PrivacySection,
} satisfies Meta<typeof PrivacySection>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Light: Story = { globals: { theme: 'light' } };
