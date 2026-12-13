import { Button, Icon } from '@allxsmith/bestax-bulma';
import {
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
import { FADE_MS, HOP_MS, NEXT_SCENE, WARP_MS, sceneInfo, type SceneId } from '../lib/spaceTrips';
import SpaceScene from './SpaceScenes';
import { WarpField } from './WarpField';
import './spaceTrip.css';

type Phase = 'in' | 'play' | 'out';

interface Point {
  x: number;
  y: number;
}

export interface SpaceTripProps {
  /** The scene the star opens. */
  scene: SceneId;
  /** Called once the trip is over and the page is back. */
  onDone: () => void;
}

interface State {
  scene: SceneId;
  phase: Phase;
  /** The scene being left for the next one, zooming away under it. */
  leaving?: SceneId;
  /** Where the next scene grows from (the Moon, say). */
  hop?: Point;
}

/** Where the scene's way on (the Moon) sits on screen, for the Fly button. */
function nextTarget(root: HTMLElement | null): Point {
  const box = root?.querySelector('.scene-next')?.getBoundingClientRect();
  if (box && box.width > 0) return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  return { x: window.innerWidth / 2, y: window.innerHeight / 3 };
}

/**
 * The Easter egg's trip: a warp jump out to a short scene, which plays and
 * then warps back to the page by itself. Earth's scene zooms on to the Moon
 * when someone taps the Moon or presses Fly to the Moon. Escape, a click or
 * tap anywhere else, or Back to the faucet warps home early. With reduced
 * motion a quick fade stands in for the warp and each scene holds still.
 */
/** Faint stars scattered over the whole screen, so the sky carries on past
 * each scene's picture. Seeded, so every trip shows the same uneven sky. */
const DUST = (() => {
  // mulberry32: small, and even enough that no two stars share a spot.
  let value = 7;
  const next = () => {
    value = (value + 0x6d2b79f5) | 0;
    let t = Math.imul(value ^ (value >>> 15), 1 | value);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return Array.from({ length: 160 }, () => {
    const x = next() * 100;
    const y = next() * 100;
    const size = next();
    const tint = next();
    return {
      x: `${x.toFixed(2)}%`,
      y: `${y.toFixed(2)}%`,
      r: size > 0.92 ? 1.5 : size > 0.6 ? 1.1 : 0.7,
      fill: tint > 0.9 ? '#5ee7df' : tint > 0.82 ? '#ffd27a' : '#e6eeff',
      opacity: 0.35 + size * 0.5,
    };
  });
})();

function SkyDust() {
  return (
    <svg className="space-trip-dust" aria-hidden="true" focusable="false">
      {DUST.map(star => (
        <circle key={`${star.x}-${star.y}`} cx={star.x} cy={star.y} r={star.r} fill={star.fill} opacity={star.opacity} />
      ))}
    </svg>
  );
}

export function SpaceTrip({ scene: first, onDone }: SpaceTripProps) {
  const [still] = useState(prefersReducedMotion);
  const [state, setState] = useState<State>({ scene: first, phase: 'in' });
  const root = useRef<HTMLDivElement>(null);
  const finished = useRef(false);
  const done = useRef(onDone);
  const captionId = useId();
  const info = sceneInfo(state.scene);
  const next = NEXT_SCENE[state.scene];
  const jumpMs = still ? FADE_MS : WARP_MS;

  useEffect(() => {
    done.current = onDone;
  }, [onDone]);

  function leave() {
    setState(current => (current.phase === 'out' ? current : { ...current, phase: 'out', leaving: undefined }));
  }

  function goOn(hop: Point) {
    // Not mid-jump: the warp in finishes first, and the warp home is final.
    if (!next || state.phase !== 'play') return;
    setState(current => ({ scene: next.scene, phase: 'play', leaving: current.scene, hop }));
  }

  // Each phase hands on to the next after its time.
  useEffect(() => {
    const wait = state.phase === 'play' ? sceneInfo(state.scene).ms : jumpMs;
    const timer = setTimeout(() => {
      if (state.phase === 'in') setState(current => ({ ...current, phase: 'play' }));
      else if (state.phase === 'play') setState(current => ({ ...current, phase: 'out', leaving: undefined }));
      else if (!finished.current) {
        finished.current = true;
        done.current();
      }
    }, wait);
    return () => clearTimeout(timer);
  }, [state.phase, state.scene, jumpMs]);

  // The scene being left goes once the next has grown over it.
  useEffect(() => {
    if (!state.leaving) return undefined;
    const timer = setTimeout(() => setState(current => ({ ...current, leaving: undefined })), HOP_MS);
    return () => clearTimeout(timer);
  }, [state.leaving]);

  // Escape warps home from anywhere.
  useEffect(() => {
    function onKey(event: globalThis.KeyboardEvent) {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setState(current => (current.phase === 'out' ? current : { ...current, phase: 'out', leaving: undefined }));
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  // Back takes focus when the trip opens, and again on the Moon, where the
  // Fly button it may have been on is gone.
  useEffect(() => {
    root.current?.querySelector<HTMLElement>('.space-trip-back')?.focus({ preventScroll: true });
  }, [state.scene]);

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

  const hopStyle = state.hop
    ? ({ '--hop-x': `${state.hop.x}px`, '--hop-y': `${state.hop.y}px` } as CSSProperties)
    : undefined;
  const warping = !still && state.phase !== 'play';

  return createPortal(
    <div
      ref={root}
      className={['space-trip', `is-${state.phase}`, still && 'is-still'].filter(Boolean).join(' ')}
      role="dialog"
      aria-modal="true"
      aria-label={info.title}
      aria-describedby={captionId}
      onClick={onClick}
      onKeyDown={keepFocus}
    >
      <SkyDust />
      {warping && <WarpField key={state.phase} ms={WARP_MS} />}
      <div className="space-trip-stage">
        {/* The scene starts once the warp lands, so its story plays from the top. */}
        {(still || state.phase !== 'in') && state.leaving && (
          <div key={state.leaving} className="space-trip-scene is-leaving" style={hopStyle}>
            <SpaceScene trip={state.leaving} />
          </div>
        )}
        {(still || state.phase !== 'in') && (
          <div
            key={state.scene}
            className={['space-trip-scene', state.leaving && 'is-arriving'].filter(Boolean).join(' ')}
            style={hopStyle}
          >
            <SpaceScene trip={state.scene} />
          </div>
        )}
      </div>
      <div className="space-trip-footer">
        {/* No words on screen: the caption is for screen readers only. */}
        <p className="space-trip-caption is-sr-only" id={captionId} aria-live="polite">
          <strong>{info.title}</strong> {info.caption}
        </p>
        <div className="buttons is-centered">
          {next && state.phase === 'play' && (
            <Button className="space-trip-next" color="info" isRounded size="small">
              {next.label}
            </Button>
          )}
          <Button className="space-trip-back" color="light" isOutlined isRounded aria-label="Back to the faucet">
            <Icon name="xmark" aria-hidden="true" />
          </Button>
        </div>
      </div>
    </div>,
    document.body
  );
}
