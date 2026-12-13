import { Component, Suspense, lazy, useRef, useState, type ReactNode } from 'react';
import { STARS, loadTrip, type SceneId } from '../lib/spaceTrips';

// The trip (warp, scenes and their styles) is its own download, fetched only
// when someone goes near a star, so the first page load stays as it was.
const SpaceTrip = lazy(() => loadTrip().then(module => ({ default: module.SpaceTrip })));

/** If the trip's download fails, the star simply does nothing and the page carries on. */
class TripGuard extends Component<{ onFail: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    this.props.onFail();
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/**
 * Three hidden stars in the hero's sky, an Easter egg: each one warps out to
 * a short scene and back (Earth's goes on to the Moon if you tap it). They
 * come after the hero's content in the page, so keyboard users reach the
 * claim form first.
 */
export function HeroStars() {
  const [opened, setOpened] = useState<SceneId | null>(null);
  const buttons = useRef<Partial<Record<SceneId, HTMLButtonElement | null>>>({});

  function close() {
    const scene = opened;
    setOpened(null);
    if (scene) buttons.current[scene]?.focus({ preventScroll: true });
  }

  function prefetch() {
    void loadTrip().catch(() => undefined);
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
          // Fetch the trip early, so the warp doesn't wait on it.
          onPointerEnter={prefetch}
          onFocus={prefetch}
          onClick={() => setOpened(star.scene)}
        >
          <span className="hero-star-glint" aria-hidden="true" />
          {star.scene === 'battle' && <span className="hero-star-cluster" aria-hidden="true" />}
        </button>
      ))}
      {opened && (
        <TripGuard key={opened} onFail={() => setOpened(null)}>
          <Suspense fallback={null}>
            <SpaceTrip scene={opened} onDone={close} />
          </Suspense>
        </TripGuard>
      )}
    </>
  );
}
