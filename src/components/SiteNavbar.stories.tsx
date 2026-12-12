import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { SiteNavbar } from './SiteNavbar';

const meta = {
  title: 'Sections/SiteNavbar',
  component: SiteNavbar,
  args: { dark: true, onDarkChange: fn() },
  // The switch works in the story, like on the page.
  render: function Render(args) {
    const [dark, setDark] = useState(args.dark);
    // Follow the dark control in the Controls panel too.
    const [darkArg, setDarkArg] = useState(args.dark);
    if (darkArg !== args.dark) {
      setDarkArg(args.dark);
      setDark(args.dark);
    }
    return (
      <SiteNavbar
        dark={dark}
        onDarkChange={next => {
          setDark(next);
          args.onDarkChange(next);
        }}
      />
    );
  },
} satisfies Meta<typeof SiteNavbar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Dark: Story = {};

export const Light: Story = { args: { dark: false }, globals: { theme: 'light' } };

/** At phone width the links fold into the burger menu, shown open here. */
export const MobileMenuOpen: Story = {
  globals: { viewport: { value: 'iphonex', isRotated: false } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const burger = canvas.getByRole('button', { name: /menu/i });
    await userEvent.click(burger);
    await expect(burger).toHaveAttribute('aria-expanded', 'true');
  },
};
