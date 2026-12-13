import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import SpaceScene from './SpaceScenes';

describe('SpaceScene', () => {
  it.each(['battle', 'earth', 'moon', 'home'] as const)('draws the %s scene as decoration', trip => {
    const { container } = render(<SpaceScene trip={trip} />);
    const svg = container.querySelector('svg');
    expect(svg).toHaveClass('space-scene', `is-${trip}`);
    // The trip's caption says what the scene shows; the art stays silent.
    expect(svg).toHaveAttribute('aria-hidden', 'true');
  });

  it('fights it out with whales and warships', () => {
    const { container } = render(<SpaceScene trip="battle" />);
    // Near, mid and far layers of reused ships and whales.
    expect(container.querySelectorAll('.battle-far, .battle-mid, .battle-near')).toHaveLength(3);
    expect(container.querySelectorAll('use[href="#raider"]').length).toBeGreaterThanOrEqual(12);
    expect(container.querySelectorAll('use[href="#pod-whale"]').length).toBeGreaterThanOrEqual(10);
    // Three raiders blow up and the rest turn tail; the whales dodge and cheer.
    expect(container.querySelectorAll('.ship-fate.is-boom')).toHaveLength(3);
    expect(container.querySelectorAll('.ship-boom')).toHaveLength(3);
    for (const move of ['roll', 'dive', 'swerve']) {
      expect(container.querySelector(`.evade.is-${move}`)).not.toBeNull();
    }
    expect(container.querySelectorAll('.whale-cheer')).toHaveLength(4);
  });

  it('lays a whale fossil on the Moon', () => {
    const { container } = render(<SpaceScene trip="moon" />);
    expect(container.querySelector('.fossil')).not.toBeNull();
  });

  it('leaves a burnt-out raider marked XRP in the distance', () => {
    const { container } = render(<SpaceScene trip="moon" />);
    expect(container.querySelector('.moon-wreck .moon-wreck-mark')).not.toBeNull();
    // The cut and the bare metal both spell XRP, and nothing else on the Moon has words.
    const words = [...container.querySelectorAll('text')].map(t => t.textContent);
    expect(words).toEqual(['XRP', 'XRP']);
  });
});

describe('SpaceScene extras', () => {
  it('gives Earth a Moon to tap, with a shimmer and no words', () => {
    const { container } = render(<SpaceScene trip="earth" />);
    expect(container.querySelector('.scene-next .earth-moon-glow')).not.toBeNull();
    expect(container.querySelector('text')).toBeNull();
  });

  it('shows the home world with its space port and whales', () => {
    const { container } = render(<SpaceScene trip="home" />);
    expect(container.querySelectorAll('.home-whale').length).toBeGreaterThanOrEqual(4);
    expect(container.querySelector('.home-beam')).not.toBeNull();
  });

  it('draws Earth as Pangea, one supercontinent', () => {
    const { container } = render(<SpaceScene trip="earth" />);
    // One landmass in each of the three copies that scroll past as it turns.
    const land = container.querySelectorAll('.pangea');
    expect(land).toHaveLength(3);
    land.forEach(path => expect(path.getAttribute('d')?.match(/Z/g)).toHaveLength(1));
  });

  it('shows Pangea on the Earth seen from the Moon too', () => {
    const { container } = render(<SpaceScene trip="moon" />);
    expect(container.querySelectorAll('.pangea')).toHaveLength(1);
  });

  it("runs the Moon's ground on past both sides of the picture", () => {
    const { container } = render(<SpaceScene trip="moon" />);
    const d = container.querySelector('.moon-ground')?.getAttribute('d') ?? '';
    const xs = [...d.matchAll(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g)].map(m => Number(m[1]));
    expect(Math.min(...xs)).toBeLessThan(0);
    expect(Math.max(...xs)).toBeGreaterThan(800);
  });
});
