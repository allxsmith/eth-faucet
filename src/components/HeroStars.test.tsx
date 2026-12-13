import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { FADE_MS, HOP_MS, WARP_MS, loadTrip, sceneInfo } from '../lib/spaceTrips';
import { HeroStars } from './HeroStars';

function reducedMotion(on: boolean) {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    query =>
      ({
        matches: on && query.includes('reduce'),
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList
  );
}

/** Clicks a star and waits for the lazy trip to arrive (promises only, so fake timers are fine). */
async function openStar(colour: string) {
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`${colour} star`, 'i') }));
  for (let tries = 0; tries < 10 && !screen.queryByRole('dialog'); tries += 1) {
    await act(async () => {});
  }
  return screen.getByRole('dialog');
}

function wait(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

const battle = sceneInfo('battle');
const earth = sceneInfo('earth');
const moon = sceneInfo('moon');

describe('HeroStars', () => {
  beforeAll(async () => {
    // Fetch the trip's chunk once, as hovering a star would.
    await loadTrip();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('hides three labelled stars, each a button', () => {
    render(<HeroStars />);
    expect(screen.getAllByRole('button')).toHaveLength(3);
    expect(screen.getByRole('button', { name: /gold star/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /blue star/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /teal star/i })).toBeInTheDocument();
  });

  it.each([
    ['gold', /battle/i],
    ['blue', /earth/i],
    ['teal', /home world/i],
  ])('the %s star opens its scene', async (colour, title) => {
    // Still, so the scene shows at once rather than after the warp.
    reducedMotion(true);
    render(<HeroStars />);
    const trip = await openStar(colour);
    expect(trip).toHaveAccessibleName(title);
    expect(trip).toHaveAttribute('aria-modal', 'true');
    expect(trip.querySelector('svg.space-scene')).not.toBeNull();
  });

  describe('with motion', () => {
    beforeEach(() => {
      reducedMotion(false);
      vi.useFakeTimers();
    });

    it('warps out, plays, warps home and returns focus to its star by itself', async () => {
      render(<HeroStars />);
      const star = screen.getByRole('button', { name: /gold star/i });
      const trip = await openStar('gold');
      expect(trip).toHaveAccessibleName(/battle/i);
      expect(trip).toHaveClass('is-in');
      expect(trip.querySelector('canvas.warp-field')).not.toBeNull();
      // The scene waits for the warp to land.
      expect(trip.querySelector('svg.space-scene')).toBeNull();
      expect(screen.getByRole('button', { name: /back to the faucet/i })).toHaveFocus();

      wait(WARP_MS);
      expect(trip).toHaveClass('is-play');
      expect(trip.querySelector('svg.space-scene')).not.toBeNull();
      expect(trip.querySelector('canvas.warp-field')).toBeNull();
      wait(battle.ms);
      expect(trip).toHaveClass('is-out');
      expect(trip.querySelector('canvas.warp-field')).not.toBeNull();
      wait(WARP_MS);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(star).toHaveFocus();
    });

    it('Escape skips to the warp home', async () => {
      render(<HeroStars />);
      const trip = await openStar('blue');
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(trip).toHaveClass('is-out');
      wait(WARP_MS);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('a click or tap anywhere skips it too', async () => {
      render(<HeroStars />);
      const trip = await openStar('teal');
      fireEvent.click(trip);
      expect(trip).toHaveClass('is-out');
    });

    it('Earth zooms on to the Moon with Fly to the Moon, then warps home by itself', async () => {
      render(<HeroStars />);
      const star = screen.getByRole('button', { name: /blue star/i });
      const trip = await openStar('blue');
      expect(trip).toHaveAccessibleName(/earth/i);
      // Not mid-jump: the way on shows once the scene does.
      expect(screen.queryByRole('button', { name: /fly to the moon/i })).not.toBeInTheDocument();
      wait(WARP_MS);
      fireEvent.click(screen.getByRole('button', { name: /fly to the moon/i }));
      expect(trip).toHaveAccessibleName(/the moon/i);
      expect(trip).toHaveClass('is-play');
      // A zoom, not a warp: Earth swells away while the Moon grows in.
      expect(trip.querySelector('canvas.warp-field')).toBeNull();
      expect(trip.querySelector('.space-trip-scene.is-leaving')).not.toBeNull();
      expect(trip.querySelector('.space-trip-scene.is-arriving')).not.toBeNull();
      // Focus moves from the gone Fly button to Back.
      expect(screen.getByRole('button', { name: /back to the faucet/i })).toHaveFocus();
      wait(HOP_MS);
      expect(trip.querySelector('.space-trip-scene.is-leaving')).toBeNull();
      // The Moon has nowhere further to go.
      expect(screen.queryByRole('button', { name: /fly to the moon/i })).not.toBeInTheDocument();
      wait(moon.ms - HOP_MS);
      expect(trip).toHaveClass('is-out');
      wait(WARP_MS);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(star).toHaveFocus();
    });

    it('Earth warps home by itself if nobody goes on', async () => {
      render(<HeroStars />);
      const trip = await openStar('blue');
      wait(WARP_MS);
      wait(earth.ms);
      expect(trip).toHaveClass('is-out');
    });

    it('a tap on the Moon in the Earth scene flies there too', async () => {
      render(<HeroStars />);
      const trip = await openStar('blue');
      wait(WARP_MS);
      fireEvent.click(trip.querySelector('.scene-next circle')!);
      expect(trip).toHaveAccessibleName(/the moon/i);
      expect(trip).toHaveClass('is-play');
    });

    it('Fly to the Moon waits for the warp to land', async () => {
      render(<HeroStars />);
      const trip = await openStar('blue');
      expect(trip.querySelector('.scene-next')).toBeNull();
      expect(screen.queryByRole('button', { name: /fly to the moon/i })).not.toBeInTheDocument();
      expect(trip).toHaveAccessibleName(/earth/i);
      expect(trip).toHaveClass('is-in');
    });

    it('Tab moves between the trip’s own buttons only', async () => {
      render(<HeroStars />);
      await openStar('blue');
      wait(WARP_MS);
      const back = screen.getByRole('button', { name: /back to the faucet/i });
      const fly = screen.getByRole('button', { name: /fly to the moon/i });
      back.focus();
      fireEvent.keyDown(back, { key: 'Tab' });
      expect(fly).toHaveFocus();
      fireEvent.keyDown(fly, { key: 'Tab' });
      expect(back).toHaveFocus();
    });

    it('keeps Tab on the Back button while the scene shows', async () => {
      render(<HeroStars />);
      await openStar('gold');
      const back = screen.getByRole('button', { name: /back to the faucet/i });
      fireEvent.keyDown(back, { key: 'Tab' });
      expect(back).toHaveFocus();
    });
  });

  describe('with reduced motion', () => {
    beforeEach(() => {
      reducedMotion(true);
      vi.useFakeTimers();
    });

    it('fades in a still scene with no warp, and Back fades it out', async () => {
      render(<HeroStars />);
      const star = screen.getByRole('button', { name: /gold star/i });
      const trip = await openStar('gold');
      expect(trip).toHaveClass('is-still');
      expect(trip.querySelector('canvas.warp-field')).toBeNull();
      wait(FADE_MS);
      expect(trip).toHaveClass('is-play');
      fireEvent.click(screen.getByRole('button', { name: /back to the faucet/i }));
      expect(trip.querySelector('canvas.warp-field')).toBeNull();
      wait(FADE_MS);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(star).toHaveFocus();
    });

    it('still returns by itself', async () => {
      render(<HeroStars />);
      await openStar('gold');
      wait(FADE_MS);
      wait(battle.ms);
      wait(FADE_MS);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('a failed download closes the trip and leaves the page as it was', async () => {
    vi.resetModules();
    vi.doMock('../lib/spaceTrips', async importOriginal => ({
      ...(await importOriginal<typeof import('../lib/spaceTrips')>()),
      loadTrip: () => Promise.reject(new Error('offline')),
    }));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { HeroStars: Fresh } = await import('./HeroStars');
    render(<Fresh />);
    fireEvent.click(screen.getByRole('button', { name: /gold star/i }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: /gold star/i })).toBeInTheDocument();
    vi.doUnmock('../lib/spaceTrips');
  });
});
