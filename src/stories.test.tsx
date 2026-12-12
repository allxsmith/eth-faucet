import { composeStories } from '@storybook/react-vite';
import { render } from '@testing-library/react';
import type { ComponentType } from 'react';
import { describe, expect, it } from 'vitest';

// Every story must render without throwing, so stories can't quietly rot.
// New *.stories.tsx files are picked up here with no change to this test.
const modules = import.meta.glob<Parameters<typeof composeStories>[0]>('./**/*.stories.tsx', {
  eager: true,
});

describe('stories', () => {
  it('finds stories', () => {
    expect(Object.keys(modules).length).toBeGreaterThan(0);
  });

  for (const [file, module] of Object.entries(modules)) {
    for (const [name, story] of Object.entries(composeStories(module))) {
      const Story = story as ComponentType;
      it(`${file} › ${name} renders`, async () => {
        const { container } = render(<Story />);
        expect(container).not.toBeEmptyDOMElement();
      });
    }
  }
});
