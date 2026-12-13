import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import SpaceScene from './SpaceScenes';

describe('SpaceScene', () => {
  it.each(['battle', 'earth', 'moon'] as const)('draws the %s scene as decoration', trip => {
    const { container } = render(<SpaceScene trip={trip} />);
    const svg = container.querySelector('svg');
    expect(svg).toHaveClass('space-scene', `is-${trip}`);
    // The trip's caption says what the scene shows; the art stays silent.
    expect(svg).toHaveAttribute('aria-hidden', 'true');
  });

  it('fights it out with whales and warships', () => {
    const { container } = render(<SpaceScene trip="battle" />);
    expect(container.querySelectorAll('.ship-fate')).toHaveLength(3);
    expect(container.querySelectorAll('.whale-cheer')).toHaveLength(3);
  });

  it('lays a whale fossil on the Moon', () => {
    const { container } = render(<SpaceScene trip="moon" />);
    expect(container.querySelector('.fossil')).not.toBeNull();
  });
});
