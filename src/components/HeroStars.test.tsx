import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ZOOM_MS, sceneInfo } from '../lib/spaceTrips';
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

const battle = sceneInfo('battle');
const moon = sceneInfo('moon');

describe('HeroStars', () => {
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
    render(<HeroStars />);
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`${colour} star`, 'i') }));
    const trip = screen.getByRole('dialog', { name: title });
    expect(trip).toHaveAttribute('aria-modal', 'true');
    // The lazy scene arrives in its own chunk.
    await waitFor(() => expect(trip.querySelector('svg.space-scene')).not.toBeNull());
  });

  describe('with motion', () => {
    beforeEach(() => {
      reducedMotion(false);
      vi.useFakeTimers();
    });

    it('zooms in, plays, zooms out and returns focus to its star by itself', () => {
      render(<HeroStars />);
      const star = screen.getByRole('button', { name: /gold star/i });
      fireEvent.click(star);
      const trip = screen.getByRole('dialog', { name: /battle/i });
      expect(trip).toHaveClass('is-in');
      expect(screen.getByRole('button', { name: /back to the faucet/i })).toHaveFocus();

      act(() => {
        vi.advanceTimersByTime(ZOOM_MS);
      });
      expect(trip).toHaveClass('is-play');
      act(() => {
        vi.advanceTimersByTime(battle.ms);
      });
      expect(trip).toHaveClass('is-out');
      act(() => {
        vi.advanceTimersByTime(ZOOM_MS);
      });
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(star).toHaveFocus();
    });

    it('Escape skips to the zoom out', () => {
      render(<HeroStars />);
      fireEvent.click(screen.getByRole('button', { name: /blue star/i }));
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(screen.getByRole('dialog')).toHaveClass('is-out');
      act(() => {
        vi.advanceTimersByTime(ZOOM_MS);
      });
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('a click or tap anywhere skips it too', () => {
      render(<HeroStars />);
      fireEvent.click(screen.getByRole('button', { name: /teal star/i }));
      fireEvent.click(screen.getByRole('dialog'));
      expect(screen.getByRole('dialog')).toHaveClass('is-out');
    });

    it('Earth goes on to the Moon with Fly to the Moon, then home by itself', () => {
      render(<HeroStars />);
      const star = screen.getByRole('button', { name: /blue star/i });
      fireEvent.click(star);
      expect(screen.getByRole('dialog', { name: /earth/i })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /fly to the moon/i })).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /fly to the moon/i }));
      const trip = screen.getByRole('dialog', { name: /the moon/i });
      expect(trip).toHaveClass('is-play');
      expect(trip).not.toHaveClass('is-out');
      // The Moon has nowhere further to go.
      expect(screen.queryByRole('button', { name: /fly to the moon/i })).not.toBeInTheDocument();
      act(() => {
        vi.advanceTimersByTime(moon.ms);
      });
      expect(trip).toHaveClass('is-out');
      act(() => {
        vi.advanceTimersByTime(ZOOM_MS);
      });
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(star).toHaveFocus();
    });

    it('a tap on the Moon in the Earth scene flies there too', async () => {
      vi.useRealTimers();
      render(<HeroStars />);
      fireEvent.click(screen.getByRole('button', { name: /blue star/i }));
      const trip = screen.getByRole('dialog', { name: /earth/i });
      await waitFor(() => expect(trip.querySelector('.scene-next')).not.toBeNull());
      fireEvent.click(trip.querySelector('.scene-next circle')!);
      expect(screen.getByRole('dialog', { name: /the moon/i })).toHaveClass('is-play');
    });

    it('Tab moves between the trip’s own buttons only', () => {
      render(<HeroStars />);
      fireEvent.click(screen.getByRole('button', { name: /blue star/i }));
      const back = screen.getByRole('button', { name: /back to the faucet/i });
      const fly = screen.getByRole('button', { name: /fly to the moon/i });
      expect(back).toHaveFocus();
      fireEvent.keyDown(back, { key: 'Tab' });
      expect(fly).toHaveFocus();
      fireEvent.keyDown(fly, { key: 'Tab' });
      expect(back).toHaveFocus();
    });

    it('keeps Tab on the Back button while the scene shows', () => {
      render(<HeroStars />);
      fireEvent.click(screen.getByRole('button', { name: /gold star/i }));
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

    it('shows a still scene with no zoom, and Back closes it at once', () => {
      render(<HeroStars />);
      const star = screen.getByRole('button', { name: /gold star/i });
      fireEvent.click(star);
      const trip = screen.getByRole('dialog', { name: /battle/i });
      expect(trip).toHaveClass('is-still');
      expect(trip).toHaveClass('is-play');
      fireEvent.click(screen.getByRole('button', { name: /back to the faucet/i }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(star).toHaveFocus();
    });

    it('still returns by itself', () => {
      render(<HeroStars />);
      fireEvent.click(screen.getByRole('button', { name: /gold star/i }));
      act(() => {
        vi.advanceTimersByTime(battle.ms);
      });
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });
});
