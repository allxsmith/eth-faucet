import { Button } from '@allxsmith/bestax-bulma';
import {
  Suspense,
  lazy,
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { prefersReducedMotion } from '../lib/motion';
import { TRIPS, ZOOM_MS, loadScenes, type TripId } from '../lib/spaceTrips';

const SpaceScene = lazy(loadScenes);

type Phase = 'in' | 'play' | 'out';

interface SpaceTripProps {
  trip: TripId;
  /** The star's centre on screen, where the zoom starts and ends. */
  origin: { x: number; y: number };
  /** Called once the trip is over and the page is back. */
  onDone: () => void;
}

/**
 * The Easter egg's trip: space zooms in from the star, a short scene plays,
 * and it zooms back to the page by itself. Escape, a click or tap anywhere,
 * or the Back button ends it early. With reduced motion there's no zoom and
 * the scene holds still.
 */
export function SpaceTrip({ trip, origin, onDone }: SpaceTripProps) {
  const info = TRIPS.find(item => item.id === trip) ?? TRIPS[0];
  const [still] = useState(prefersReducedMotion);
  const [phase, setPhase] = useState<Phase>(still ? 'play' : 'in');
  const root = useRef<HTMLDivElement>(null);
  const finished = useRef(false);
  const done = useRef(onDone);
  const captionId = useId();

  useEffect(() => {
    done.current = onDone;
  }, [onDone]);

  function finish() {
    if (finished.current) return;
    finished.current = true;
    done.current();
  }

  // Each phase hands on to the next after its time.
  useEffect(() => {
    const wait = phase === 'play' ? info.ms : ZOOM_MS;
    const timer = setTimeout(() => {
      if (phase === 'in') setPhase('play');
      else if (phase === 'play' && !still) setPhase('out');
      else finish();
    }, wait);
    return () => clearTimeout(timer);
  }, [phase, still, info.ms]);

  function skip() {
    if (still) finish();
    else setPhase('out');
  }

  // Escape ends the trip from anywhere.
  useEffect(() => {
    function onKey(event: globalThis.KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        if (still) finish();
        else setPhase('out');
      }
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [still]);

  // The Back button takes focus, so Enter or Space ends the trip too.
  useEffect(() => {
    root.current?.querySelector<HTMLButtonElement>('.space-trip-back')?.focus({ preventScroll: true });
  }, []);

  // Back is the only control, so Tab stays on it rather than wandering into
  // the page hidden behind.
  function keepFocus(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'Tab') return;
    event.preventDefault();
    root.current?.querySelector<HTMLButtonElement>('.space-trip-back')?.focus();
  }

  const style = { '--trip-x': `${origin.x}px`, '--trip-y': `${origin.y}px` } as CSSProperties;

  return createPortal(
    <div
      ref={root}
      className={['space-trip', `is-${phase}`, still && 'is-still'].filter(Boolean).join(' ')}
      role="dialog"
      aria-modal="true"
      aria-label={info.title}
      aria-describedby={captionId}
      style={style}
      onClick={skip}
      onKeyDown={keepFocus}
    >
      <div className="space-trip-scene">
        <Suspense fallback={null}>
          <SpaceScene trip={trip} />
        </Suspense>
      </div>
      <div className="space-trip-footer">
        <p className="space-trip-caption" id={captionId}>
          <strong>{info.title}</strong> {info.caption}
        </p>
        <Button className="space-trip-back" color="light" isOutlined isRounded size="small">
          Back to the faucet
        </Button>
      </div>
    </div>,
    document.body
  );
}
