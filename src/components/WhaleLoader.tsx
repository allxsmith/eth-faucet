import { StatusRegion } from '@allxsmith/bestax-bulma';

interface WhaleLoaderProps {
  /**
   * What's happening, shown beside the whale and read out once by a bestax
   * StatusRegion (except inline). Leave it out when other text already says
   * it, and the whale is only decoration.
   */
  label?: string;
  /**
   * 'inline' sits inside a button or a line of text, the size of the text
   * around it, and leaves the announcing to the page (a button's name already
   * says it). 'small' sits in a line of a form; 'medium' stands centred on
   * its own.
   */
  size?: 'inline' | 'small' | 'medium';
  className?: string;
}

interface Announcement {
  id: string;
}

const describe = (item: Announcement) => item.id;

// Fixed positions so the picture is the same on every render.
const DROPS: [number, number, number][] = [
  [15, 9, 1.3],
  [12.5, 8, 1],
  [17.5, 8, 1],
];
const STARS: [number, number, number][] = [
  [16, 17, 0.8],
  [20, 16, 0.6],
  [23, 19, 0.7],
  [13, 21, 0.5],
];

/** The whale picture alone, animated, hidden from assistive tech. */
export function WhaleArt({ className }: { className?: string }) {
  return (
    <svg
      className={['whale-loader-art', className].filter(Boolean).join(' ')}
      viewBox="0 0 34 28"
      aria-hidden="true"
      focusable="false"
    >
      <g className="whale-loader-spout">
        {DROPS.map(([x, y, r], index) => (
          <circle
            key={`${x}-${y}`}
            className="whale-loader-drop"
            style={{ animationDelay: `${index * 0.35}s` }}
            cx={x}
            cy={y}
            r={r}
            fill="#5ee7df"
          />
        ))}
      </g>
      <g className="whale-loader-whale">
        <path
          d="M3 19 C3 14 8 12 14 12 C19 12 22 14 24 16 L27 12 C27 16 26 18 25 19 C26 20 27 22 27 25 L23 21 C20 24 16 25 12 25 C6 25 3 23 3 19 Z"
          fill="#2b4fa8"
          stroke="#5ee7df"
          strokeWidth="1"
          strokeLinejoin="round"
        />
        {STARS.map(([x, y, r], index) => (
          <circle
            key={`${x}-${y}`}
            className="whale-loader-star"
            style={{ animationDelay: `${index * 0.4}s` }}
            cx={x}
            cy={y}
            r={r}
            fill={index === 0 ? '#ffd27a' : '#f4f7ff'}
          />
        ))}
        <circle cx="8" cy="18" r="1.2" fill="#f4f7ff" />
      </g>
    </svg>
  );
}

/**
 * The cosmic whale swimming in place and spouting ETH drops, for anything the
 * page is waiting on: a payout, a sign-in, the human check. It holds still for
 * anyone who asks for reduced motion.
 */
export function WhaleLoader({ label, size = 'small', className }: WhaleLoaderProps) {
  const classes = ['whale-loader', `is-${size}`, className].filter(Boolean).join(' ');
  if (size === 'inline') {
    return (
      <span className={classes}>
        <WhaleArt />
        {label && <span className="whale-loader-label">{label}</span>}
      </span>
    );
  }
  return (
    <div className={classes}>
      <WhaleArt />
      {label && (
        <>
          <span className="whale-loader-label">{label}</span>
          <StatusRegion items={[{ id: label }]} describe={describe} />
        </>
      )}
    </div>
  );
}
