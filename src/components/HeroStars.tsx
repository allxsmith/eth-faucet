import { useRef, useState } from 'react';
import { STARS, loadScenes, type SceneId } from '../lib/spaceTrips';
import { SpaceTrip } from './SpaceTrip';

interface Opened {
  scene: SceneId;
  /** Where the star sits on screen, so the zoom starts from it. */
  origin: { x: number; y: number };
}

/**
 * Three hidden stars in the hero's sky, an Easter egg: each one zooms into
 * space for a short scene and back (Earth's goes on to the Moon if you tap
 * it). They come after the hero's content in the
 * page, so keyboard users reach the claim form first.
 */
export function HeroStars() {
  const [opened, setOpened] = useState<Opened | null>(null);
  const buttons = useRef<Partial<Record<SceneId, HTMLButtonElement | null>>>({});

  function open(scene: SceneId, button: HTMLButtonElement) {
    const box = button.getBoundingClientRect();
    setOpened({ scene, origin: { x: box.left + box.width / 2, y: box.top + box.height / 2 } });
  }

  function close() {
    const scene = opened?.scene;
    setOpened(null);
    if (scene) buttons.current[scene]?.focus({ preventScroll: true });
  }

  return (
    <>
      {STARS.map(star => (
        <button
          key={star.scene}
          ref={element => {
            buttons.current[star.scene] = element;
          }}
          type="button"
          className={`hero-star is-${star.scene}`}
          aria-label={star.label}
          // Fetch the scenes early, so the zoom doesn't wait on them.
          onPointerEnter={loadScenes}
          onFocus={loadScenes}
          onClick={event => open(star.scene, event.currentTarget)}
        >
          <span className="hero-star-glint" aria-hidden="true" />
        </button>
      ))}
      {opened && <SpaceTrip scene={opened.scene} origin={opened.origin} onDone={close} />}
    </>
  );
}
