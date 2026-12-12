import { composeStories, setProjectAnnotations } from '@storybook/react-vite';
import { describe, expect, it } from 'vitest';
import preview from '../.storybook/preview';

// Every story must render, and its play function must pass, so stories can't
// quietly rot. New *.stories.tsx files are picked up here with no change to
// this test. The preview's decorators (theme) apply, as in Storybook.
setProjectAnnotations(preview);

/** The part of a composed story this test uses. */
interface RunnableStory {
  run(context?: { canvasElement?: HTMLElement }): Promise<void>;
}

const modules = import.meta.glob<Parameters<typeof composeStories>[0]>('./**/*.stories.tsx', {
  eager: true,
});

describe('stories', () => {
  it('finds stories', () => {
    expect(Object.keys(modules).length).toBeGreaterThan(0);
  });

  for (const [file, module] of Object.entries(modules)) {
    for (const [name, composed] of Object.entries(composeStories(module))) {
      const story = composed as RunnableStory;
      it(`${file} › ${name} renders and plays`, async () => {
        const canvas = document.createElement('div');
        document.body.appendChild(canvas);
        try {
          await story.run({ canvasElement: canvas });
          expect(canvas).not.toBeEmptyDOMElement();
        } finally {
          canvas.remove();
        }
      });
    }
  }
});
