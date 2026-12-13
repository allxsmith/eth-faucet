import { useEffect, useRef, useState } from 'react';
import { TRICK_MS, WHALE_TRICKS, type WhaleTrick } from '../lib/whaleTricks';
import { CosmicWhale } from './CosmicWhale';

interface WhaleButtonProps {
  /** Which trick the first click does. Stories use it to start on another. */
  firstTrick?: number;
}

/**
 * The hero's cosmic whale, for fun: it glows and its stars twinkle under the
 * cursor or keyboard focus, and each click (or tap) does the next trick. A
 * tap also shows the glow, since phones have no hover. The trick is told to
 * screen readers in a status line. Clicks during a trick are ignored, so it
 * always finishes.
 */
export function WhaleButton({ firstTrick = 0 }: WhaleButtonProps) {
  const [trick, setTrick] = useState<WhaleTrick | null>(null);
  const [said, setSaid] = useState('');
  const next = useRef(firstTrick);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  function play() {
    if (trick) return;
    const chosen = WHALE_TRICKS[next.current % WHALE_TRICKS.length];
    next.current += 1;
    setTrick(chosen.id);
    setSaid(chosen.says);
    timer.current = setTimeout(() => setTrick(null), TRICK_MS);
  }

  return (
    <>
      <button
        type="button"
        className={['whale-button', trick && 'is-glowing'].filter(Boolean).join(' ')}
        data-trick={trick ?? undefined}
        aria-label="Make the whale do a trick"
        onClick={play}
      >
        <CosmicWhale className="cosmic-whale" />
      </button>
      <span className="is-sr-only" role="status">
        {said}
      </span>
    </>
  );
}
