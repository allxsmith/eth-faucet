import type { CSSProperties } from 'react';

/** Original art: a whale made of night sky, spouting Sepolia ETH drops. */

// Fixed positions so the picture is the same on every render.
const BODY_STARS: [number, number, number][] = [
  [120, 170, 1.6], [158, 150, 1.2], [205, 140, 2.2], [248, 132, 1.4], [292, 136, 1.8],
  [336, 146, 1.2], [378, 160, 2], [420, 176, 1.3], [180, 188, 1.1], [232, 176, 1.6],
  [284, 170, 1.2], [330, 186, 2.4], [372, 200, 1.1], [150, 214, 1.4], [212, 206, 1.2],
  [262, 214, 1.8], [450, 190, 1.5], [304, 222, 1.1],
];
const CONSTELLATION: [number, number][] = [
  [205, 140], [248, 132], [292, 136], [330, 186], [378, 160], [420, 176],
];
const DIAMONDS: [number, number, number][] = [
  [196, 92, 1], [190, 64, 0.9], [198, 38, 0.8], [166, 52, 0.85], [140, 56, 0.75],
  [118, 74, 0.7], [226, 50, 0.85], [252, 56, 0.75], [274, 74, 0.7],
];
// Extra drops that only fly when the whale does its spout trick.
const BURST: [number, number, number][] = [
  [196, 110, 3.2], [184, 112, 2.4], [208, 112, 2.4], [190, 116, 2], [202, 116, 2],
  [176, 114, 1.8], [216, 114, 1.8], [196, 114, 2.6],
];
const DROPS: [number, number, number][] = [
  [180, 78, 3], [208, 74, 2.6], [152, 66, 2.2], [240, 64, 2.2], [128, 92, 2],
  [266, 92, 2], [104, 104, 1.6], [288, 108, 1.6], [196, 18, 1.8],
];

export function CosmicWhale({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 620 340"
      role="img"
      aria-label="A whale made of stars spouting drops of ETH"
    >
      <defs>
        <linearGradient id="whale-body" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2b4fa8" />
          <stop offset="0.55" stopColor="#18306f" />
          <stop offset="1" stopColor="#0d1a44" />
        </linearGradient>
        <linearGradient id="whale-belly" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3f72c9" />
          <stop offset="1" stopColor="#2a4f99" />
        </linearGradient>
        <radialGradient id="spout-glow" cx="0.5" cy="0.6" r="0.6">
          <stop offset="0" stopColor="#5ee7df" stopOpacity="0.55" />
          <stop offset="1" stopColor="#5ee7df" stopOpacity="0" />
        </radialGradient>
        <filter id="soft-glow" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="2.2" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {/* Spout: a fan of light and a fountain of drops */}
      <ellipse cx="196" cy="70" rx="120" ry="70" fill="url(#spout-glow)" />
      <path
        d="M188 120 C176 92 160 70 122 70 M196 118 C196 90 196 60 196 26 M204 120 C216 92 232 70 270 70"
        fill="none"
        stroke="#5ee7df"
        strokeOpacity="0.35"
        strokeWidth="2"
        strokeLinecap="round"
        strokeDasharray="2 7"
      />
      <g filter="url(#soft-glow)">
        {DIAMONDS.map(([x, y, s]) => (
          <g key={`d${x}-${y}`} transform={`translate(${x} ${y}) scale(${s})`}>
            <polygon points="0,-11 7,0 0,11 -7,0" fill="#d9f2ff" />
            <polygon points="0,-11 7,0 0,3" fill="#9fd8ff" />
          </g>
        ))}
        {DROPS.map(([x, y, r]) => (
          <circle key={`p${x}-${y}`} cx={x} cy={y} r={r} fill="#5ee7df" />
        ))}
      </g>

      {/* Tail (it flaps when the whale is clicked) */}
      <path
        className="whale-tail"
        d="M470 186 C500 170 518 146 532 116 C546 132 566 140 600 138 C580 158 560 172 536 182 C560 190 580 206 596 228 C566 222 536 210 506 200 Z"
        fill="url(#whale-body)"
        stroke="#5ee7df"
        strokeOpacity="0.6"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      {/* Body */}
      <path
        d="M60 214 C60 160 140 122 252 120 C360 118 436 150 482 186 C444 228 380 256 292 262 C180 270 60 262 60 214 Z"
        fill="url(#whale-body)"
        stroke="#5ee7df"
        strokeOpacity="0.7"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      {/* Belly and its grooves */}
      <path
        d="M70 228 C120 252 210 262 300 256 C370 252 424 232 466 200 C430 236 372 262 292 266 C190 272 96 262 70 228 Z"
        fill="url(#whale-belly)"
        opacity="0.9"
      />
      <g stroke="#8fb4ff" strokeOpacity="0.45" strokeWidth="1.5" fill="none" strokeLinecap="round">
        <path d="M96 238 C150 254 230 260 300 255" />
        <path d="M120 248 C180 260 250 263 320 256" />
        <path d="M160 257 C220 264 290 265 350 252" />
      </g>
      {/* Flipper */}
      <path
        d="M214 248 C226 282 250 306 284 318 C276 292 266 270 252 252 Z"
        fill="#1d3b85"
        stroke="#5ee7df"
        strokeOpacity="0.6"
        strokeWidth="2"
        strokeLinejoin="round"
      />

      {/* The night sky inside the whale */}
      <polyline
        points={CONSTELLATION.map(p => p.join(',')).join(' ')}
        fill="none"
        stroke="#cfe0ff"
        strokeOpacity="0.4"
        strokeWidth="1"
      />
      {BODY_STARS.map(([x, y, r], index) => (
        <circle
          key={`s${x}-${y}`}
          className="whale-star"
          style={{ animationDelay: `${(index % 6) * 0.25}s` }}
          cx={x}
          cy={y}
          r={r}
          fill="#f4f7ff"
        />
      ))}
      <circle cx="330" cy="186" r="3.2" fill="#ffd27a" />
      <circle cx="205" cy="140" r="2.8" fill="#ffd27a" />

      {/* Eye and smile */}
      <circle cx="112" cy="204" r="6" fill="#f4f7ff" />
      <circle cx="113.5" cy="204.5" r="3" fill="#0b1026" />
      <path d="M68 222 C84 232 104 236 126 234" fill="none" stroke="#0b1026" strokeOpacity="0.6" strokeWidth="2" strokeLinecap="round" />
      {/* Blowhole */}
      <ellipse cx="196" cy="122" rx="7" ry="2.5" fill="#0b1026" opacity="0.7" />

      {/* The trick's burst of ETH diamonds: hidden until the whale is clicked. */}
      <g className="whale-burst" filter="url(#soft-glow)">
        {BURST.map(([x, y, r], index) => (
          <polygon
            key={`b${x}-${y}`}
            className="whale-burst-drop"
            style={
              {
                '--burst-x': `${(x - 196) * 4}px`,
                '--burst-y': `${-90 - (index % 3) * 20}px`,
                '--burst-delay': `${index * 0.04}s`,
              } as CSSProperties
            }
            points={`${x},${y - r * 3} ${x + r * 2},${y} ${x},${y + r * 3} ${x - r * 2},${y}`}
            fill={index % 2 ? '#9fd8ff' : '#d9f2ff'}
          />
        ))}
      </g>
    </svg>
  );
}

/** Small mark for the navbar and favicon. */
export function WhaleMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <circle cx="16" cy="16" r="16" fill="#0b1026" />
      <path d="M5 19 C5 14 10 12 16 12 C21 12 24 14 26 16 L29 12 C29 16 28 18 27 19 C28 20 29 22 29 25 L25 21 C22 24 18 25 14 25 C8 25 5 23 5 19 Z" fill="#2b4fa8" stroke="#5ee7df" strokeWidth="1" />
      <circle cx="10" cy="18" r="1.2" fill="#f4f7ff" />
      <path d="M15 11 L15 6 M12 8 L15 5 L18 8" fill="none" stroke="#5ee7df" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="19" cy="17" r="0.8" fill="#ffd27a" />
      <circle cx="22" cy="19" r="0.6" fill="#f4f7ff" />
    </svg>
  );
}
