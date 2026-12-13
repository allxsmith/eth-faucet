import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { WarpField } from './WarpField';

describe('WarpField', () => {
  it('draws on a canvas hidden from assistive tech, and copes with no 2D context', () => {
    // jsdom has no canvas drawing, the same as a browser that refuses one.
    const { container, unmount } = render(<WarpField ms={1200} />);
    expect(container.querySelector('canvas')).toHaveAttribute('aria-hidden', 'true');
    unmount();
  });
});
