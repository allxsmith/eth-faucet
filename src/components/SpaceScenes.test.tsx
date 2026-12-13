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

  it('shows the home world with its starbase and whales', () => {
    const { container } = render(<SpaceScene trip="home" />);
    expect(container.querySelectorAll('.home-whale').length).toBeGreaterThanOrEqual(4);
    expect(container.querySelector('.starbase')).not.toBeNull();
    expect(container.querySelector('.home-beam')).not.toBeNull();
    // Pictures only: no words anywhere in the scene.
    expect(container.querySelector('text')).toBeNull();
  });

  it('marks the starbase with Ether diamonds', () => {
    const { container } = render(<SpaceScene trip="home" />);
    expect(container.querySelector('defs #eth-logo')).not.toBeNull();
    expect(container.querySelectorAll('.starbase use[href="#eth-logo"]').length).toBeGreaterThanOrEqual(3);
  });

  it("roots every coral tree on the planet's curve, upright to it", () => {
    const { container } = render(<SpaceScene trip="home" />);
    const trees = [...container.querySelectorAll('.home-tree')];
    expect(trees.length).toBeGreaterThanOrEqual(4);
    for (const tree of trees) {
      const [, x, y, deg] = (tree.getAttribute('transform') ?? '').match(/translate\((\S+) (\S+)\) rotate\((\S+)\)/)!.map(Number);
      // On the rim of the planet (centre 400,820, radius 520)...
      expect(Math.hypot(x - 400, y - 820)).toBeCloseTo(523, 0);
      // ...and leaning out along the radius, not straight up the screen.
      const radial = (Math.atan2(x - 400, 820 - y) * 180) / Math.PI;
      expect(deg).toBeCloseTo(radial, 0);
    }
  });

  it("circles the planet's middle with its rings: far half behind the planet, near half in front", () => {
    const { container } = render(<SpaceScene trip="home" />);
    const back = container.querySelector('.home-rings.is-back');
    const front = container.querySelector('.home-rings.is-front');
    const city = container.querySelector('.home-city');
    expect(back).not.toBeNull();
    expect(front).not.toBeNull();
    // Paint order: far half, then the planet and its city, then the near half.
    expect(back!.compareDocumentPosition(city!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(city!.compareDocumentPosition(front!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Centred well below the horizon (y 300), not perched on top of it like a hat.
    for (const path of container.querySelectorAll('.home-rings path')) {
      const startY = Number(path.getAttribute('d')!.split(' ')[1]);
      expect(startY).toBeGreaterThan(400);
    }
  });

  it('hides a whale city under the waves', () => {
    const { container } = render(<SpaceScene trip="home" />);
    const city = container.querySelector('.home-city');
    expect(city).not.toBeNull();
    // Clipped to the sea, so nothing of it shows above the water.
    expect(city).toHaveAttribute('clip-path', 'url(#home-sea-clip)');
    expect(container.querySelector('#home-sea-clip circle')).not.toBeNull();
  });

  it('puts a glint on the Moon, the way on, and the same flare on the wreck', () => {
    const earth = render(<SpaceScene trip="earth" />).container;
    expect(earth.querySelector('.scene-next .moon-glint')).not.toBeNull();
    const moon = render(<SpaceScene trip="moon" />).container;
    expect(moon.querySelector('.moon-wreck .wreck-flare')).not.toBeNull();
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
