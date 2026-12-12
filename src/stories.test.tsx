import { composeStories, setProjectAnnotations } from '@storybook/react-vite';
import { render } from '@testing-library/react';
import type { ComponentType } from 'react';
import { describe, expect, it } from 'vitest';
import preview from '../.storybook/preview';

// Every story must render, and its play function must pass, so stories can't
// quietly rot. New *.stories.tsx files are picked up here with no change to
// this test. The preview's decorators (theme) apply, as in Storybook.
setProjectAnnotations(preview);

/** The parts of a composed story this test uses. */
type ComposedStory = ComponentType & {
  load(): Promise<void>;
  play?(context: { canvasElement: HTMLElement }): Promise<void>;
};

const modules = import.meta.glob<Parameters<typeof composeStories>[0]>('./**/*.stories.tsx', {
  eager: true,
});

describe('stories', () => {
  it('finds stories', () => {
    expect(Object.keys(modules).length).toBeGreaterThan(0);
  });

  for (const [file, module] of Object.entries(modules)) {
    for (const [name, composed] of Object.entries(composeStories(module))) {
      const Story = composed as ComposedStory;
      it(`${file} › ${name} renders and plays`, async () => {
        // load() runs the story's loaders and beforeEach. Rendering through
        // Testing Library means its cleanup unmounts the story after the test.
        await Story.load();
        const { container } = render(<Story />);
        await Story.play?.({ canvasElement: container });
        expect(container).not.toBeEmptyDOMElement();
      });
    }
  }
});
