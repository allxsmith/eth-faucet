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
  type MouseEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { prefersReducedMotion } from '../lib/motion';
import { NEXT_SCENE, ZOOM_MS, loadScenes, sceneInfo, type SceneId } from '../lib/spaceTrips';

const SpaceScene = lazy(loadScenes);

type Phase = 'in' | 'play' | 'out';

interface Point {
  x: number;
  y: number;
}

interface SpaceTripProps {
  /** The scene the star opens. */
  scene: SceneId;
  /** The star's centre on screen, where the zoom starts and ends. */
  origin: Point;
  /** Called once the trip is over and the page is back. */
  onDone: () => void;
}

interface State {
  scene: SceneId;
  phase: Phase;
  /** The scene being left for the next one, zooming away under it. */
  leaving?: SceneId;
  /** Where the next scene opens from (the Moon, say). */
  hop?: Point;
}

/** Where the scene's way on (the Moon) sits on screen, for the Fly button. */
function nextTarget(root: HTMLElement | null): Point {
  const box = root?.querySelector('.scene-next')?.getBoundingClientRect();
  if (box && box.width > 0) return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  return { x: window.innerWidth / 2, y: window.innerHeight / 3 };
}

/**
 * The Easter egg's trip: space zooms in from the star, a short scene plays,
 * and it zooms back to the page by itself. Earth's scene goes on to the Moon
 * when someone taps the Moon or presses Fly to the Moon. Escape, a click or
 * tap anywhere else, or Back to the faucet ends it early. With reduced
 * motion there's no zoom and each scene holds still.
 */
export function SpaceTrip({ scene: first, origin, onDone }: SpaceTripProps) {
  const [still] = useState(prefersReducedMotion);
  const [state, setState] = useState<State>({ scene: first, phase: still ? 'play' : 'in' });
  const root = useRef<HTMLDivElement>(null);
  const finished = useRef(false);
  const done = useRef(onDone);
  const captionId = useId();
  const info = sceneInfo(state.scene);
  const next = NEXT_SCENE[state.scene];

  useEffect(() => {
    done.current = onDone;
  }, [onDone]);

  function finish() {
    if (finished.current) return;
    finished.current = true;
    done.current();
  }

  function leave() {
    if (still) finish();
    else setState(current => (current.phase === 'out' ? current : { ...current, phase: 'out' }));
  }

  function goOn(hop: Point) {
    if (!next || state.phase === 'out') return;
    setState(current => ({ scene: next.scene, phase: 'play', leaving: current.scene, hop }));
  }

  // Each phase hands on to the next after its time.
  useEffect(() => {
    const wait = state.phase === 'play' ? sceneInfo(state.scene).ms : ZOOM_MS;
    const timer = setTimeout(() => {
      if (state.phase === 'in') setState(current => ({ ...current, phase: 'play' }));
      else if (state.phase === 'play' && !still) setState(current => ({ ...current, phase: 'out' }));
      else finish();
    }, wait);
    return () => clearTimeout(timer);
  }, [state.phase, state.scene, still]);

  // The scene being left goes once the next has opened over it.
  useEffect(() => {
    if (!state.leaving) return undefined;
    const timer = setTimeout(() => setState(current => ({ ...current, leaving: undefined })), ZOOM_MS);
    return () => clearTimeout(timer);
  }, [state.leaving]);

  // Escape ends the trip from anywhere.
  useEffect(() => {
    function onKey(event: globalThis.KeyboardEvent) {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      if (still) finish();
      else setState(current => ({ ...current, phase: 'out' }));
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [still]);

  // Back takes focus, so Enter or Space ends the trip too.
  useEffect(() => {
    root.current?.querySelector<HTMLElement>('.space-trip-back')?.focus({ preventScroll: true });
  }, []);

  function onClick(event: MouseEvent<HTMLDivElement>) {
    const target = event.target as Element;
    if (next && target.closest('.scene-next')) goOn({ x: event.clientX, y: event.clientY });
    else if (next && target.closest('.space-trip-next')) goOn(nextTarget(root.current));
    else leave();
  }

  // The trip's own buttons are its only controls, so Tab moves between them
  // rather than wandering into the page hidden behind.
  function keepFocus(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'Tab') return;
    const controls = Array.from(root.current?.querySelectorAll<HTMLElement>('.space-trip-footer button') ?? []);
    if (controls.length === 0) return;
    event.preventDefault();
    const at = controls.indexOf(document.activeElement as HTMLElement);
    const step = event.shiftKey ? -1 : 1;
    controls[(at + step + controls.length) % controls.length].focus();
  }

  const style = { '--trip-x': `${origin.x}px`, '--trip-y': `${origin.y}px` } as CSSProperties;
  const hopStyle = state.hop
    ? ({ '--hop-x': `${state.hop.x}px`, '--hop-y': `${state.hop.y}px` } as CSSProperties)
    : undefined;

  return createPortal(
    <div
      ref={root}
      className={['space-trip', `is-${state.phase}`, still && 'is-still'].filter(Boolean).join(' ')}
      role="dialog"
      aria-modal="true"
      aria-label={info.title}
      aria-describedby={captionId}
      style={style}
      onClick={onClick}
      onKeyDown={keepFocus}
    >
      <div className="space-trip-stage">
        {state.leaving && (
          <div key={state.leaving} className="space-trip-scene is-leaving" style={hopStyle}>
            <Suspense fallback={null}>
              <SpaceScene trip={state.leaving} />
            </Suspense>
          </div>
        )}
        <div
          key={state.scene}
          className={['space-trip-scene', state.leaving && 'is-arriving'].filter(Boolean).join(' ')}
          style={hopStyle}
        >
          <Suspense fallback={null}>
            <SpaceScene trip={state.scene} />
          </Suspense>
        </div>
      </div>
      <div className="space-trip-footer">
        <p className="space-trip-caption" id={captionId} aria-live="polite">
          <strong>{info.title}</strong> {info.caption}
        </p>
        <div className="buttons is-centered">
          {next && state.phase !== 'out' && (
            <Button className="space-trip-next" color="info" isRounded size="small">
              {next.label}
            </Button>
          )}
          <Button className="space-trip-back" color="light" isOutlined isRounded size="small">
            Back to the faucet
          </Button>
        </div>
      </div>
    </div>,
    document.body
  );
}
