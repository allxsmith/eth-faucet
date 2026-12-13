import { useRef, useState } from 'react';
import { TRIPS, loadScenes, type TripId } from '../lib/spaceTrips';
import { SpaceTrip } from './SpaceTrip';

interface Opened {
  trip: TripId;
  /** Where the star sits on screen, so the zoom starts from it. */
  origin: { x: number; y: number };
}

/**
 * Three hidden stars in the hero's sky, an Easter egg: each one zooms into
 * space for a short scene and back. They come after the hero's content in the
 * page, so keyboard users reach the claim form first.
 */
export function HeroStars() {
  const [opened, setOpened] = useState<Opened | null>(null);
  const buttons = useRef<Partial<Record<TripId, HTMLButtonElement | null>>>({});

  function open(trip: TripId, button: HTMLButtonElement) {
    const box = button.getBoundingClientRect();
    setOpened({ trip, origin: { x: box.left + box.width / 2, y: box.top + box.height / 2 } });
  }

  function close() {
    const trip = opened?.trip;
    setOpened(null);
    if (trip) buttons.current[trip]?.focus({ preventScroll: true });
  }

  return (
    <>
      {TRIPS.map(trip => (
        <button
          key={trip.id}
          ref={element => {
            buttons.current[trip.id] = element;
          }}
          type="button"
          className={`hero-star is-${trip.id}`}
          aria-label={trip.starLabel}
          // Fetch the scenes early, so the zoom doesn't wait on them.
          onPointerEnter={loadScenes}
          onFocus={loadScenes}
          onClick={event => open(trip.id, event.currentTarget)}
        >
          <span className="hero-star-glint" aria-hidden="true" />
        </button>
      ))}
      {opened && <SpaceTrip trip={opened.trip} origin={opened.origin} onDone={close} />}
    </>
  );
}
