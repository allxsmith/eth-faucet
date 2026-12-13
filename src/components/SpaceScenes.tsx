/**
 * The Easter egg scenes behind the hero's hidden stars: original art, drawn
 * in SVG and animated in CSS (spaceScenes.css). This file is its own chunk,
 * loaded only when someone finds a star. With reduced motion the
 * `.space-trip.is-still` rules hold every scene on one still frame, the one
 * each element's base style draws.
 */
import type { CSSProperties, JSX } from 'react';
import './spaceScenes.css';
import type { SceneId } from '../lib/spaceTrips';

const W = 800;
const H = 500;

/** A fixed, repeatable scatter of stars (no Math.random, so renders match). */
function starField(count: number, seed: number): [number, number, number, number][] {
  let value = seed;
  const next = () => {
    value = (value * 9301 + 49297) % 233280;
    return value / 233280;
  };
  return Array.from({ length: count }, () => [
    Math.round(next() * W),
    Math.round(next() * H),
    0.6 + next() * 1.4,
    next(),
  ]);
}

function Stars({ count, seed, maxY = H }: { count: number; seed: number; maxY?: number }) {
  return (
    <g className="scene-stars">
      {starField(count, seed)
        .filter(([, y]) => y < maxY)
        .map(([x, y, r, delay]) => (
          <circle
            key={`${x}-${y}`}
            cx={x}
            cy={y}
            r={r}
            fill={delay > 0.85 ? '#ffd27a' : '#f4f7ff'}
            style={{ animationDelay: `${delay * 2}s` }}
          />
        ))}
    </g>
  );
}

/** The cosmic whale, small, in side view facing left (flip to face right). */
function SceneWhale({ flip = false }: { flip?: boolean }) {
  return (
    <g transform={flip ? 'scale(-1 1)' : undefined}>
      <g transform="translate(-17 -18)">
        <path
          d="M5 19 C5 14 10 12 16 12 C21 12 24 14 26 16 L29 12 C29 16 28 18 27 19 C28 20 29 22 29 25 L25 21 C22 24 18 25 14 25 C8 25 5 23 5 19 Z"
          fill="url(#scene-whale-body)"
          stroke="#5ee7df"
          strokeWidth="0.8"
          strokeLinejoin="round"
        />
        <path d="M6 21 C10 24 16 24.5 22 22.5" fill="none" stroke="#8fb4ff" strokeOpacity="0.5" strokeWidth="0.5" />
        <circle cx="10" cy="18" r="1.1" fill="#f4f7ff" />
        <circle cx="10.3" cy="18.1" r="0.5" fill="#0b1026" />
        <circle cx="17" cy="16" r="0.6" fill="#ffd27a" />
        <circle cx="20" cy="18" r="0.45" fill="#f4f7ff" />
        <circle cx="15" cy="20" r="0.4" fill="#f4f7ff" />
        <circle cx="23" cy="17.5" r="0.4" fill="#f4f7ff" />
      </g>
    </g>
  );
}

function SharedDefs() {
  return (
    <defs>
      <linearGradient id="scene-whale-body" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#3f72c9" />
        <stop offset="1" stopColor="#15296a" />
      </linearGradient>
      <filter id="scene-glow" x="-50%" y="-50%" width="200%" height="200%">
        <feGaussianBlur stdDeviation="3" result="blur" />
        <feMerge>
          <feMergeNode in="blur" />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>
      <radialGradient id="scene-nebula" cx="0.5" cy="0.5" r="0.5">
        <stop offset="0" stopColor="#7a3fc9" stopOpacity="0.35" />
        <stop offset="1" stopColor="#7a3fc9" stopOpacity="0" />
      </radialGradient>
    </defs>
  );
}

/** A four-point sparkle: sunlight off bare metal, flaring now and then. */
function Glint({ x, y, size = 1, className }: { x: number; y: number; size?: number; className: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${size})`}>
      <g className={`scene-glint ${className}`}>
        <circle r="5" fill="#ffd27a" opacity="0.45" filter="url(#scene-glow)" />
        <path d="M0 -9 L1.3 -1.3 L9 0 L1.3 1.3 L0 9 L-1.3 1.3 L-9 0 L-1.3 -1.3 Z" fill="#fff6d0" filter="url(#scene-glow)" />
        <circle r="1.6" fill="#ffffff" />
      </g>
    </g>
  );
}

/* ---------- Battle at the gold star ---------- */

/** A repeatable crowd of points inside a box, for the far fleets and flashes. */
function scatter(count: number, seed: number, x0: number, x1: number, y0: number, y1: number) {
  return starField(count, seed).map(([x, y]) => [x0 + (x / W) * (x1 - x0), y0 + (y / H) * (y1 - y0)] as const);
}

const FAR_RAIDERS = scatter(9, 5, 560, 780, 40, 440);
const FAR_WHALES = scatter(7, 8, 30, 250, 50, 440);
const FAR_FLASHES = scatter(6, 13, 220, 620, 60, 420);
const MID_RAIDERS = [
  [600, 110],
  [690, 205],
  [615, 300],
  [705, 395],
] as const;
const MID_WHALES = [
  [160, 115, 'roll'],
  [105, 225, 'dive'],
  [190, 320, 'swerve'],
  [120, 415, 'roll'],
] as const;
/** Which mid-field raiders blow up, and when (seconds). The last one is the big one. */
const BOOMS: Record<number, number> = { 0: 4.1, 2: 5.3, 1: 6 };

const delay = (seconds: number) => ({ animationDelay: `${seconds}s` }) as CSSProperties;

/** The battle's own shapes, drawn once and reused many times with <use>. */
function BattleDefs() {
  return (
    <defs>
      {/* An original alien raider, nose to the left: a dark green arrowhead
          hull, claw-tipped wings swept forward past the cockpit, a hot red core. */}
      <g id="raider">
        <path className="raider-engine" d="M40 -5 L56 0 L40 5 Z" fill="#ff6a3d" />
        <path
          d="M30 -8 L6 -22 L-30 -46 L-17 -27 L-25 -24 L-6 -12 Z M30 8 L6 22 L-30 46 L-17 27 L-25 24 L-6 12 Z"
          fill="#1f5a2e"
          stroke="#7dff9a"
          strokeWidth="1"
          strokeLinejoin="round"
        />
        <path d="M-48 0 L-20 -7 L26 -11 L42 -4 L42 4 L26 11 L-20 7 Z" fill="#0d2a15" stroke="#7dff9a" strokeWidth="1.2" strokeLinejoin="round" />
        <path d="M-38 0 L30 0 M4 -9 L14 -4 M4 9 L14 4" stroke="#7dff9a" strokeOpacity="0.4" />
        <circle cx="4" cy="0" r="3.5" fill="#ff8a5c" filter="url(#scene-glow)" />
      </g>
      <g id="pod-whale">
        <SceneWhale flip />
      </g>
      {/* Bolts with fading trails: green from the raiders, teal from the whales. */}
      <linearGradient id="bolt-green" x1="0" x2="1">
        <stop offset="0" stopColor="#d4ffdc" />
        <stop offset="0.25" stopColor="#3dff7a" />
        <stop offset="1" stopColor="#3dff7a" stopOpacity="0" />
      </linearGradient>
      <linearGradient id="bolt-teal" x1="1" x2="0">
        <stop offset="0" stopColor="#e6fffd" />
        <stop offset="0.25" stopColor="#5ee7df" />
        <stop offset="1" stopColor="#5ee7df" stopOpacity="0" />
      </linearGradient>
    </defs>
  );
}

function Boom({ at, big = false }: { at: number; big?: boolean }) {
  return (
    <g className="ship-boom" style={delay(at)}>
      <circle r={big ? 60 : 36} fill="#ffb347" opacity="0.7" filter="url(#scene-glow)" />
      <circle r={big ? 30 : 18} fill="#fff3d6" />
      {[0, 45, 90, 135, 180, 225, 270, 315].map(angle => (
        <rect key={angle} x="26" y="-1.5" width="10" height="3" rx="1.5" fill="#7dff9a" transform={`rotate(${angle})`} />
      ))}
    </g>
  );
}

/**
 * A fleet of green alien raiders against a pod of cosmic whales, in three
 * depth layers that drift at different speeds. Far off, small ships trade
 * beams and flashes; in the middle, the raiders fire and the whales roll,
 * dive and swerve out of the way before answering; up close, a big raider
 * sweeps past. Three raiders blow up (the last shakes the camera), the rest
 * turn tail, and the pod cheers.
 */
function BattleScene() {
  return (
    <>
      <BattleDefs />
      <ellipse cx="420" cy="250" rx="320" ry="210" fill="url(#scene-nebula)" />
      <Stars count={90} seed={11} />
      <circle cx="400" cy="70" r="10" fill="#ffd27a" filter="url(#scene-glow)" className="gold-star" />

      <g className="battle-camera">
        {/* Far: a wider battle, small and dim */}
        <g className="battle-far" opacity="0.5">
          {FAR_RAIDERS.map(([x, y], i) => (
            <g key={`fr${i}`} transform={`translate(${x} ${y})`}>
              <g className="raider-enter" style={delay(i * 0.12)}>
                <use href="#raider" transform="scale(0.32)" />
              </g>
            </g>
          ))}
          {FAR_WHALES.map(([x, y], i) => (
            <g key={`fw${i}`} transform={`translate(${x} ${y})`}>
              <g className="pod-enter" style={delay(i * 0.1)}>
                <use href="#pod-whale" transform="scale(1.3)" />
              </g>
            </g>
          ))}
          {FAR_RAIDERS.slice(0, 6).map(([x, y], i) => (
            <line
              key={`fb${i}`}
              className="far-beam"
              style={delay(1.2 + i * 0.41)}
              x1={x - 14}
              y1={y}
              x2={FAR_WHALES[i][0] + 18}
              y2={FAR_WHALES[i][1] + (i % 2 ? 22 : -22)}
              stroke={i % 3 ? '#7dff9a' : '#5ee7df'}
              strokeWidth="1"
            />
          ))}
          {FAR_FLASHES.map(([x, y], i) => (
            <circle key={`ff${i}`} className="far-flash" style={delay(1.6 + i * 0.53)} cx={x} cy={y} r="7" fill="#ffd9a0" />
          ))}
        </g>

        {/* Middle: the main fight */}
        <g className="battle-mid">
          {MID_RAIDERS.map(([x, y], i) => (
            <g key={`mr${i}`} transform={`translate(${x} ${y})`}>
              <g className={`ship-fate ${i in BOOMS ? 'is-boom' : 'is-flee'}`} style={i in BOOMS ? delay(BOOMS[i] + 0.15) : undefined}>
                <g className="raider-enter" style={delay(0.3 + i * 0.18)}>
                  <use href="#raider" />
                </g>
              </g>
              {[0, 1].map(shot => (
                <rect
                  key={shot}
                  className="raider-bolt"
                  style={delay(1.3 + i * 0.27 + shot * 0.5)}
                  x="-84"
                  y={shot * 6 - 3}
                  width="36"
                  height="3"
                  rx="1.5"
                  fill="url(#bolt-green)"
                />
              ))}
              {i in BOOMS && <Boom at={BOOMS[i]} big={i === 1} />}
            </g>
          ))}
          {MID_WHALES.map(([x, y, move], i) => (
            <g key={`mw${i}`} transform={`translate(${x} ${y})`}>
              <g className="whale-cheer" style={delay(7.2 + i * 0.12)}>
                <g className={`evade is-${move}`} style={delay(1.5 + i * 0.35)}>
                  <g className="pod-enter" style={delay(i * 0.15)}>
                    <use href="#pod-whale" transform="scale(3.4)" />
                  </g>
                </g>
              </g>
              {[0, 1].map(shot => (
                <rect
                  key={shot}
                  className="whale-bolt"
                  style={delay(2.6 + i * 0.3 + shot * 0.45)}
                  x="40"
                  y={shot * 5 - 2}
                  width="32"
                  height="3"
                  rx="1.5"
                  fill="url(#bolt-teal)"
                />
              ))}
            </g>
          ))}
        </g>

        {/* Near: a big raider sweeps past, guns blazing, and a whale rolls clear */}
        <g className="battle-near">
          <g transform="translate(300 455)">
            <g className="evade is-roll" style={delay(2.9)}>
              <use href="#pod-whale" transform="scale(6)" />
            </g>
          </g>
          <g transform="translate(520 60)">
            <g className="raider-sweep" style={delay(2.2)}>
              <use href="#raider" transform="scale(1.9)" />
              <rect className="sweep-bolt" x="-150" y="-2" width="60" height="4" rx="2" fill="url(#bolt-green)" />
            </g>
          </g>
        </g>
      </g>
      <rect className="battle-flash" x={-W} y={-H} width={W * 3} height={H * 3} fill="#fff3d6" />
    </>
  );
}

/* ---------- Earth ---------- */

// Stylised landmasses on one 340-wide strip, drawn twice so the spin loops.
/** Pangea, the one supercontinent: Laurasia to the north, Gondwana to the
 * south, and the Tethys Sea biting in from the east between them. */
const PANGEA =
  'M60 60 C90 30 160 20 220 30 C260 36 290 50 300 70 C306 90 290 110 270 118 ' +
  'C240 126 200 128 175 140 C160 148 158 162 172 170 C200 178 240 180 268 196 ' +
  'C292 210 296 238 280 260 C258 290 210 312 160 310 C120 308 86 290 78 262 ' +
  'C70 232 76 200 68 176 C58 150 42 120 46 92 C48 76 52 66 60 60 Z';

/** The Moon's horizon, curving down smoothly beyond the picture's edges. */
const MOON_HORIZON =
  'M-800 420 C-500 400 -180 368 0 340 C180 312 600 310 800 345 C1000 380 1300 410 1600 420';

function EarthScene() {
  return (
    <>
      <defs>
        <radialGradient id="earth-ocean" cx="0.62" cy="0.38" r="0.75">
          <stop offset="0" stopColor="#4aa3ff" />
          <stop offset="0.6" stopColor="#1d5fb8" />
          <stop offset="1" stopColor="#0d2f66" />
        </radialGradient>
        <linearGradient id="earth-night" x1="1" y1="0" x2="0" y2="0">
          <stop offset="0.35" stopColor="#020617" stopOpacity="0" />
          <stop offset="1" stopColor="#020617" stopOpacity="0.75" />
        </linearGradient>
        <radialGradient id="sun-glow">
          <stop offset="0" stopColor="#fff3d6" stopOpacity="0.5" />
          <stop offset="1" stopColor="#fff3d6" stopOpacity="0" />
        </radialGradient>
        <clipPath id="earth-clip">
          <circle cx="400" cy="270" r="170" />
        </clipPath>
      </defs>
      <circle cx={W} cy="150" r="460" fill="url(#sun-glow)" />
      <Stars count={80} seed={23} />
      {/* The Moon: tap it to fly there (SpaceTrip handles the tap). */}
      <g className="scene-next">
        <circle cx="660" cy="105" r="62" fill="transparent" />
        <circle className="earth-moon-glow" cx="660" cy="105" r="40" fill="#cfe0ff" filter="url(#scene-glow)" />
        <circle className="earth-moon-ring" cx="660" cy="105" r="40" fill="none" stroke="#e6eeff" strokeWidth="1" />
        <circle cx="660" cy="105" r="32" fill="#c3c6cf" />
        <circle cx="650" cy="96" r="6" fill="#a3a6b1" />
        <circle cx="670" cy="114" r="4.5" fill="#a3a6b1" />
        <circle cx="664" cy="92" r="3" fill="#a3a6b1" />
        <path d="M660 73 A32 32 0 0 0 660 137 A20 32 0 0 1 660 73 Z" fill="#020617" opacity="0.35" />
        {/* Sunlight catching the wreck's bare metal, far off on the lunar
            surface: the hint that there's something to find there */}
        <Glint x={680} y={106} size={1.3} className="moon-glint" />
      </g>

      <circle cx="400" cy="270" r="182" fill="#7fc4ff" opacity="0.25" filter="url(#scene-glow)" />
      <circle cx="400" cy="270" r="170" fill="url(#earth-ocean)" />
      <g clipPath="url(#earth-clip)">
        <g className="earth-spin">
          {[0, 340, 680].map(offset => (
            <g key={offset} transform={`translate(${170 + offset} 110)`}>
              <path className="pangea" d={PANGEA} fill="#4caf6a" stroke="#8fd19e" strokeOpacity="0.4" strokeWidth="1" />
            </g>
          ))}
        </g>
        <g className="earth-clouds" fill="#ffffff" opacity="0.55">
          <ellipse cx="300" cy="170" rx="60" ry="8" />
          <ellipse cx="470" cy="210" rx="80" ry="9" />
          <ellipse cx="360" cy="330" rx="70" ry="7" />
          <ellipse cx="520" cy="360" rx="50" ry="6" />
          <ellipse cx="640" cy="260" rx="60" ry="8" />
        </g>
        <rect x="230" y="100" width="340" height="340" fill="url(#earth-night)" />
        <g className="earth-cities" fill="#ffd27a">
          {[
            [262, 230],
            [270, 244],
            [284, 300],
            [300, 214],
            [252, 320],
            [292, 360],
            [276, 190],
          ].map(([x, y]) => (
            <circle key={`${x}-${y}`} cx={x} cy={y} r="1.4" />
          ))}
        </g>
      </g>
      <circle cx="400" cy="270" r="170" fill="none" stroke="#9fd8ff" strokeOpacity="0.6" strokeWidth="2" />

      {/* A cosmic whale swims past the planet */}
      <g transform="translate(0 120)">
        <g className="earth-whale">
          <g className="whale-bob">
            <g transform="scale(4)">
              <SceneWhale flip />
            </g>
            {[-6, 0, 6].map(dx => (
              <circle key={dx} className="trail-drop" cx={dx - 70} cy="-10" r="2.5" fill="#5ee7df" style={delay((dx + 6) / 20)} />
            ))}
          </g>
        </g>
      </g>
    </>
  );
}

/* ---------- The Moon ---------- */

// The fossil's spine: one vertebra every 22 units, smaller toward the tail.
const SPINE = Array.from({ length: 15 }, (_, i) => {
  const x = 282 + i * 22;
  const y = 344 + Math.sin(i / 2.4) * 5 + i * 0.6;
  const size = 1 - i * 0.035;
  return { x, y, size };
});

function MoonScene() {
  return (
    <g className="moon-pan">
      <defs>
        <linearGradient id="moon-ground" gradientUnits="userSpaceOnUse" x1="0" y1="310" x2="0" y2={H + 400}>
          <stop offset="0" stopColor="#a4a7b1" />
          <stop offset="1" stopColor="#55585f" />
        </linearGradient>
        <radialGradient id="earthrise" cx="0.35" cy="0.35" r="0.7">
          <stop offset="0" stopColor="#5fb2ff" />
          <stop offset="1" stopColor="#1a4f9c" />
        </radialGradient>
      </defs>
      <Stars count={110} seed={37} maxY={330} />

      {/* Earth hanging over the lunar horizon */}
      <circle cx="620" cy="105" r="54" fill="#7fc4ff" opacity="0.25" filter="url(#scene-glow)" />
      <circle cx="620" cy="105" r="46" fill="url(#earthrise)" />
      <path className="pangea" d={PANGEA} transform="translate(578 65.4) scale(0.24)" fill="#4caf6a" />
      <path d="M620 59 A46 46 0 0 0 620 151 A30 46 0 0 1 620 59 Z" fill="#020617" opacity="0.55" />

      {/* Ghostly outline of the whale it once was */}
      <path
        className="fossil-ghost"
        d="M140 330 C150 250 260 230 380 236 C480 240 560 268 610 300 L650 262 C654 296 648 318 640 330 C650 340 660 360 664 390 L620 350 C560 380 460 392 360 388 C240 384 136 380 140 330 Z"
        fill="none"
        stroke="#5ee7df"
        strokeWidth="2"
        strokeDasharray="3 8"
        strokeLinecap="round"
      />

      {/* Lunar ground and craters */}
      {/* The ground runs on past the picture's edges, so tall or wide screens see no seam. */}
      {/* One smooth horizon that runs on past both sides of the picture, so
          wide and tall screens show no corner where the ground meets the edge */}
      <path className="moon-ground" d={`${MOON_HORIZON} L${W * 2} ${H * 3} L${-W} ${H * 3} Z`} fill="url(#moon-ground)" />
      <path d={MOON_HORIZON} fill="none" stroke="#c9ccd4" strokeOpacity="0.6" strokeWidth="1.5" />
      {[
        [90, 420, 46, 12],
        [700, 410, 54, 13],
        [470, 460, 70, 14],
        [250, 470, 30, 8],
        [760, 470, 26, 7],
      ].map(([cx, cy, rx, ry]) => (
        <g key={`${cx}-${cy}`}>
          <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill="#4b4e55" />
          <ellipse cx={cx} cy={cy - 2} rx={rx * 0.8} ry={ry * 0.6} fill="#3e4147" />
          <path
            d={`M${cx - rx} ${cy} A${rx} ${ry} 0 0 0 ${cx + rx} ${cy}`}
            fill="none"
            stroke="#b9bcc6"
            strokeOpacity="0.6"
            strokeWidth="1.5"
          />
        </g>
      ))}

      {/* Far off on the horizon, a raider from the same ancient battle: burnt
          out, nose down in the dust, one wing snapped off, XRP scratched on its hull */}
      <g className="moon-wreck">
        <ellipse cx="734" cy="371" rx="34" ry="4" fill="#5d6068" opacity="0.6" />
        <g transform="translate(724 348) rotate(-26) scale(0.8)">
          <path
            d="M30 -8 L6 -22 L-30 -46 L-17 -27 L-25 -24 L-6 -12 Z M30 8 L6 22 L-6 30 L-2 24 L-10 21 L-6 12 Z"
            fill="#2c2c30"
            stroke="#5b5d63"
            strokeWidth="1"
            strokeLinejoin="round"
          />
          <path d="M-48 0 L-20 -7 L26 -11 L42 -4 L42 4 L26 11 L-20 7 Z" fill="#1d1d20" stroke="#55575d" strokeWidth="1.2" strokeLinejoin="round" />
          <path d="M40 -5 L50 -1 L46 2 L40 5 Z" fill="#141416" />
          {/* Dust settled on the upper edges over the ages */}
          <path d="M-30 -46 L6 -22 L30 -8 M-48 0 L-20 -7 L26 -11" fill="none" stroke="#9a9da7" strokeOpacity="0.5" strokeWidth="1.5" />
          <g fill="#0e0e10">
            <circle cx="-14" cy="-30" r="2.4" />
            <circle cx="16" cy="-15" r="1.6" />
            <circle cx="30" cy="6" r="1.8" />
          </g>
          <g
            className="moon-wreck-mark"
            fontFamily="Georgia, 'Times New Roman', serif"
            fontSize="14"
            fontWeight="700"
            letterSpacing="1"
            textAnchor="middle"
          >
            {/* A dark cut, then the bare metal showing through the soot */}
            <text x="4.6" y="5.6" fill="#0b0b0d">
              XRP
            </text>
            <text className="moon-wreck-glint" x="4" y="5" fill="#a9acb5">
              XRP
            </text>
          </g>
        </g>
        {/* The same flare that shows from Earth */}
        <Glint x={748} y={337} size={1} className="wreck-flare" />
        {/* The snapped-off wing, and regolith drifted over the buried nose */}
        <path d="M764 366 L780 360 L787 366 L774 368 Z" fill="#2c2c30" stroke="#5b5d63" strokeWidth="0.8" />
        <path d="M668 372 C676 355 696 347 712 353 C726 358 738 365 758 372 Z" fill="url(#moon-ground)" />
        <path d="M668 372 C676 355 696 347 712 353 C726 358 738 365 758 372" fill="none" stroke="#c9ccd4" strokeOpacity="0.45" />
      </g>

      {/* The fossil: skull, spine, ribs, flipper and tail bones, half in the dust */}
      <g className="fossil" stroke="#a69d86" strokeWidth="1.2" strokeLinejoin="round">
        {SPINE.slice(0, 8).map(({ x, y }, i) => (
          <path
            key={`rib-${x}`}
            d={`M${x} ${y + 4} C${x - 10} ${y + 18} ${x - 6} ${y + 32} ${x + 6} ${y + 38 - i * 2}`}
            fill="none"
            stroke="#ece6d3"
            strokeWidth="4"
            strokeLinecap="round"
          />
        ))}
        <path
          d="M150 360 C148 330 192 318 244 322 C266 324 280 334 282 350 C266 366 222 374 182 374 C162 374 150 370 150 360 Z"
          fill="#ece6d3"
        />
        <path d="M156 366 C190 372 240 370 278 352" fill="none" stroke="#a69d86" strokeWidth="2" />
        <ellipse cx="200" cy="343" rx="9" ry="6" fill="#3a3c42" />
        <ellipse cx="240" cy="334" rx="5" ry="2.5" fill="#3a3c42" />
        {SPINE.map(({ x, y, size }) => (
          <rect
            key={`v-${x}`}
            x={x - 8 * size}
            y={y - 6 * size}
            width={16 * size}
            height={12 * size}
            rx={4 * size}
            fill="#ece6d3"
          />
        ))}
        <g fill="none" stroke="#ece6d3" strokeWidth="3.5" strokeLinecap="round">
          <path d="M300 372 L318 398 M306 372 L330 394 M312 370 L340 388" />
          <path d="M606 352 L640 326 L660 312 M606 352 L644 360 L668 372" />
        </g>
        <ellipse cx="420" cy="392" rx="70" ry="10" fill="#8a8d96" stroke="none" />
        <ellipse cx="560" cy="380" rx="40" ry="7" fill="#8a8d96" stroke="none" />
      </g>

      {/* Footprints of whoever found it */}
      <g fill="#6c6f77">
        {[0, 1, 2, 3, 4].map(i => (
          <ellipse key={i} cx={700 - i * 26} cy={440 - i * 9 + (i % 2) * 8} rx="5" ry="3" />
        ))}
      </g>

      <g className="moon-dust" fill="#d9dbe2">
        {[
          [200, 300],
          [340, 290],
          [480, 300],
          [600, 296],
          [260, 280],
        ].map(([x, y], i) => (
          <circle key={`${x}-${y}`} cx={x} cy={y} r="1.6" style={delay(i * 0.6)} />
        ))}
      </g>
    </g>
  );
}


/* ---------- Cetus Prime, the whales' home world ---------- */

const HOME_WHALES = [
  { y: 395, s: 5.5, dir: 'right', ms: 8, delay: 0, still: 240 },
  { y: 105, s: 3, dir: 'left', ms: 7, delay: 0.6, still: 560 },
  { y: 250, s: 2, dir: 'right', ms: 10, delay: 1.2, still: 120 },
  { y: 300, s: 1.6, dir: 'left', ms: 9, delay: 0.2, still: 660 },
  { y: 60, s: 1.3, dir: 'right', ms: 11, delay: 2, still: 300 },
] as const;

/** The ocean planet: a great circle whose top edge is the horizon. */
const PLANET = { cx: 400, cy: 820, r: 520 } as const;

/**
 * Where a thing stands on the planet's rim at a given x: the point on the
 * curve and the angle (degrees) that keeps it upright to the surface.
 */
function onPlanet(x: number, lift = 0) {
  const angle = Math.asin((x - PLANET.cx) / PLANET.r);
  const r = PLANET.r + lift;
  return {
    x: +(PLANET.cx + r * Math.sin(angle)).toFixed(1),
    y: +(PLANET.cy - r * Math.cos(angle)).toFixed(1),
    deg: +((angle * 180) / Math.PI).toFixed(1),
  };
}

/**
 * The planet's rings circle its middle, far below the horizon, tilted toward
 * us: the far half rises past the planet's flanks and passes behind it, the
 * near half sweeps across its face at the bottom of the picture. Each ring is
 * drawn as two arcs, so the planet can sit between them.
 */
const RINGS = [
  { rx: 650, ry: 50, width: 14, color: '#8fd1ff', opacity: 0.3 },
  { rx: 610, ry: 44, width: 6, color: '#ffd27a', opacity: 0.2 },
] as const;
const RING_CENTER = { x: 400, y: 436 } as const;

function PlanetRings({ half }: { half: 'back' | 'front' }) {
  // From the left end to the right end: clockwise over the top for the far
  // half, back under the bottom for the near half.
  const sweep = half === 'back' ? 1 : 0;
  return (
    <g className={`home-rings is-${half}`} fill="none" transform={`rotate(-2 ${RING_CENTER.x} ${RING_CENTER.y})`}>
      {RINGS.map(ring => (
        <path
          key={ring.rx}
          d={`M${RING_CENTER.x - ring.rx} ${RING_CENTER.y} A${ring.rx} ${ring.ry} 0 0 ${sweep} ${RING_CENTER.x + ring.rx} ${RING_CENTER.y}`}
          stroke={ring.color}
          strokeOpacity={ring.opacity}
          strokeWidth={ring.width}
        />
      ))}
    </g>
  );
}

/** Coral trees along the rim: x, size, and whether they glow pink or teal. */
const CORAL_TREES = [
  [62, 0.9, 1],
  [118, 1.15, 0],
  [168, 0.75, 1],
  [612, 0.85, 0],
  [652, 1.2, 1],
  [714, 0.8, 0],
] as const;

// The starbase's window rows, its two docking rings' running lights, and
// the whale city's lit windows, each as a fixed list.
const HULL_WINDOWS = Array.from({ length: 30 }, (_, i) => [((i % 3) - 1) * 8, -34 + Math.floor(i / 3) * 9] as const);
const RING_LIGHTS = Array.from({ length: 9 }, (_, i) => (i - 4) * 0.33);
const CITY_WINDOWS = [
  [292, 400],
  [300, 418],
  [296, 436],
  [304, 454],
  [500, 410],
  [506, 428],
  [498, 446],
  [380, 430],
  [400, 412],
  [420, 430],
  [400, 450],
  [236, 474],
  [250, 470],
  [552, 470],
  [568, 466],
] as const;
const BUBBLES = [
  [330, 440, 2.4],
  [372, 400, 1.6],
  [432, 396, 2],
  [470, 440, 1.4],
  [520, 420, 1.8],
  [270, 458, 1.5],
] as const;

/** The Ether diamond, as the Ethereum Foundation draws it: four facets, lit from the left. */
function EthLogo() {
  return (
    <g id="eth-logo">
      <path d="M0 -16 L-10 0.5 L0 6.5 Z" fill="#c8cff5" />
      <path d="M0 -16 L10 0.5 L0 6.5 Z" fill="#8a92b2" />
      <path d="M0 8.5 L-10 2.5 L0 16 Z" fill="#c8cff5" />
      <path d="M0 8.5 L10 2.5 L0 16 Z" fill="#8a92b2" />
    </g>
  );
}

/** A tilted ring round the spine, in two halves: the back half goes behind the hull, the front half in front. */
function Ring({ y, rx, ry, half, width, color }: { y: number; rx: number; ry: number; half: 'back' | 'front'; width: number; color: string }) {
  const sweep = half === 'back' ? 1 : 0;
  return (
    <path
      d={`M${-rx} ${y} A${rx} ${ry} 0 0 ${sweep} ${rx} ${y}`}
      fill="none"
      stroke={color}
      strokeWidth={width}
      strokeLinecap="round"
    />
  );
}

/**
 * An orbital starbase: a tall spindle of a hull with a command tower, a
 * habitat ring up top, a wide docking ring with four pylons and pods, a
 * lower ring and a landing beam from its keel. Ether diamonds glow on the
 * hull and on the two outer pods.
 */
function Starbase() {
  return (
    <g className="starbase" transform="translate(400 158)">
      {/* Back halves of the rings, behind the hull */}
      <Ring y={-62} rx={72} ry={14} half="back" width={6} color="#2a3f86" />
      <Ring y={10} rx={112} ry={22} half="back" width={7} color="#24387a" />
      <Ring y={64} rx={50} ry={9} half="back" width={5} color="#24387a" />
      {/* Docking pylons out to the pods */}
      <path d="M-24 10 L-150 10 M24 10 L150 10 M-18 18 L-82 40 M18 18 L82 40" stroke="#5f79c4" strokeWidth="3.5" strokeLinecap="round" />
      {/* Spokes from the spine to the habitat ring */}
      <path d="M-14 -62 L-70 -64 M14 -62 L70 -64 M0 -58 L0 -48" stroke="#5f79c4" strokeWidth="2" />

      {/* The hull: a tapering spindle, command tower on top */}
      <path d="M0 -150 L0 -112" stroke="#8fb4ff" strokeWidth="2" />
      <path d="M-12 -112 L12 -112 L18 -76 L-18 -76 Z" fill="#2f4a9a" stroke="#8fb4ff" strokeWidth="1" strokeLinejoin="round" />
      <path d="M-22 -112 L22 -112 L16 -104 L-16 -104 Z" fill="#3d5cb8" stroke="#8fb4ff" strokeWidth="1" />
      <path
        d="M-18 -76 L18 -76 L26 -46 L26 44 L14 84 L5 102 L-5 102 L-14 84 L-26 44 L-26 -46 Z"
        fill="url(#home-hull)"
        stroke="#8fb4ff"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <path d="M-26 -46 L26 -46 M-26 44 L26 44 M-14 84 L14 84" stroke="#8fb4ff" strokeOpacity="0.5" />
      <g fill="#ffe6a8">
        {HULL_WINDOWS.map(([x, y], i) => (
          <rect
            key={`${x}-${y}`}
            className={i % 7 === 3 ? 'home-light' : undefined}
            x={x - 2}
            y={y}
            width="4"
            height="2.4"
            rx="0.6"
            opacity={i % 5 === 2 ? 0.35 : 0.9}
            style={i % 7 === 3 ? delay(i * 0.13) : undefined}
          />
        ))}
      </g>
      {/* The big Ether diamond on the hull, on a lit panel */}
      <rect x="-15" y="-74" width="30" height="26" rx="3" fill="#0f1a44" stroke="#8fb4ff" strokeOpacity="0.6" />
      <g className="home-eth" transform="translate(0 -61) scale(0.72)">
        <use href="#eth-logo" filter="url(#scene-glow)" />
      </g>

      {/* Front halves of the rings, with running lights */}
      <Ring y={-62} rx={72} ry={14} half="front" width={6} color="#3d5cb8" />
      <Ring y={10} rx={112} ry={22} half="front" width={7} color="#3a56ad" />
      <Ring y={64} rx={50} ry={9} half="front" width={5} color="#3a56ad" />
      {RING_LIGHTS.map((t, i) => (
        <circle
          key={t}
          className="home-chase"
          cx={(112 * Math.sin(t)).toFixed(1)}
          cy={(10 + 22 * Math.cos(t)).toFixed(1)}
          r="2.2"
          fill="#ffd27a"
          style={delay(i * 0.15)}
        />
      ))}
      <g fill="#9ff7ee">
        {[-48, -24, 0, 24, 48].map(x => (
          <circle key={x} cx={x} cy={-62 + 14 * Math.sqrt(1 - (x / 72) ** 2)} r="1.6" />
        ))}
      </g>

      {/* Docking pods, Ether diamonds on the two outer ones */}
      {[-1, 1].map(side => (
        <g key={side} transform={`translate(${side * 156} 10)`}>
          <rect x="-12" y="-10" width="24" height="20" rx="5" fill="#1c2f6b" stroke="#8fb4ff" strokeWidth="1.2" />
          <g transform="scale(0.5)">
            <use href="#eth-logo" />
          </g>
          <circle cx={side * 14} cy="0" r="3.2" fill="#5ee7df" className="home-blink" style={delay(side > 0 ? 0.5 : 0)} />
        </g>
      ))}
      {[-1, 1].map(side => (
        <rect key={side} x={side * 84 - 7} y="36" width="14" height="10" rx="3" fill="#1c2f6b" stroke="#8fb4ff" />
      ))}
      <circle cy="-152" r="4" fill="#ffd27a" className="home-blink" style={delay(0.2)} />
    </g>
  );
}

/** A coral tree, rooted on the planet's rim and standing straight up from it. */
function CoralTree({ x, size, pink }: { x: number; size: number; pink: boolean }) {
  const spot = onPlanet(x, 3);
  const glow = pink ? '#ff7ab6' : '#5ee7df';
  return (
    <g className="home-tree" transform={`translate(${spot.x} ${spot.y}) rotate(${spot.deg}) scale(${size})`}>
      <g className="home-tree-sway" style={delay(x / 200)}>
        <path d="M-3 4 C-2 -8 -2 -18 0 -30 C2 -18 2 -8 3 4 Z" fill="#1d4f5c" />
        <path
          d="M0 -10 C-6 -16 -12 -20 -15 -30 M0 -17 C6 -22 11 -27 12 -36 M0 -27 C-3 -33 -2 -39 0 -44 M-8 -19 C-11 -20 -15 -20 -18 -18"
          fill="none"
          stroke="#2a6f7d"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <g fill={glow}>
          <circle cx="-15" cy="-31" r="3" />
          <circle cx="12" cy="-37" r="2.7" />
          <circle cx="0" cy="-45" r="3.3" />
          <circle cx="-18.5" cy="-18" r="2" />
        </g>
      </g>
    </g>
  );
}

/**
 * The whales' city under the waves: a great lattice dome crowned with a
 * whale's tail, spiral shell towers, smaller domes joined by glowing tubes,
 * light falling through the water and bubbles rising.
 */
function WhaleCity() {
  return (
    <g className="home-city" clipPath="url(#home-sea-clip)">
      {/* Light falling through the water */}
      <g className="home-rays" fill="#d9fffb">
        <path d="M330 300 L352 300 L318 500 L268 500 Z" />
        <path d="M410 300 L428 300 L452 500 L404 500 Z" />
        <path d="M486 304 L500 306 L560 500 L522 500 Z" />
      </g>
      {/* The seabed, running on down past the picture for tall screens */}
      <path d="M-200 560 C100 482 260 474 400 468 C540 462 700 482 1000 560 L1000 1400 L-200 1400 Z" fill="#06283a" />
      {/* Tubes between the domes */}
      <g fill="none" stroke="#9ff7ee" strokeOpacity="0.55" strokeWidth="4">
        <path d="M262 470 Q300 446 342 452" />
        <path d="M458 452 Q506 444 534 466" />
      </g>
      {/* Spiral shell towers */}
      {[
        [298, 470, 92],
        [502, 470, 80],
      ].map(([x, base, tall]) => (
        <g key={x}>
          <path d={`M${x - 14} ${base} C${x - 12} ${base - tall * 0.6} ${x - 4} ${base - tall * 0.9} ${x} ${base - tall} C${x + 4} ${base - tall * 0.9} ${x + 12} ${base - tall * 0.6} ${x + 14} ${base} Z`} fill="#185c74" stroke="#9ff7ee" strokeOpacity="0.7" />
          <path
            d={`M${x - 12} ${base - tall * 0.25} L${x + 12} ${base - tall * 0.38} M${x - 10} ${base - tall * 0.5} L${x + 10} ${base - tall * 0.62} M${x - 7} ${base - tall * 0.72} L${x + 7} ${base - tall * 0.83}`}
            stroke="#9ff7ee"
            strokeOpacity="0.5"
          />
          <circle cx={x} cy={base - tall - 3} r="2.6" fill="#ffd27a" className="home-blink" />
        </g>
      ))}
      {/* Side domes */}
      {[
        [244, 478, 30, 22],
        [560, 474, 34, 24],
      ].map(([x, y, rx, ry]) => (
        <path key={x} d={`M${x - rx} ${y} A${rx} ${ry} 0 0 1 ${x + rx} ${y} Z`} fill="url(#home-city-dome)" stroke="#9ff7ee" strokeOpacity="0.7" />
      ))}
      {/* The great dome, its lattice, and a whale's tail on top */}
      <path d="M336 472 A64 64 0 0 1 464 472 Z" fill="url(#home-city-dome)" stroke="#d9fffb" strokeOpacity="0.8" strokeWidth="1.5" />
      <g fill="none" stroke="#d9fffb" strokeOpacity="0.35">
        <path d="M400 408 L400 472 M400 408 C370 420 356 446 358 472 M400 408 C430 420 444 446 442 472" />
        <path d="M346 446 C380 438 420 438 454 446 M341 460 C380 454 420 454 459 460" />
      </g>
      <path
        className="home-fluke"
        d="M400 408 L400 394 C394 386 384 384 376 388 C386 390 394 394 400 398 C406 394 414 390 424 388 C416 384 406 386 400 394"
        fill="#5ee7df"
        stroke="#5ee7df"
        strokeWidth="1.5"
        strokeLinejoin="round"
        filter="url(#scene-glow)"
      />
      <g fill="#ffe6a8">
        {CITY_WINDOWS.map(([x, y], i) => (
          <circle key={`${x}-${y}`} className="home-light" cx={x} cy={y} r="1.6" style={delay(i * 0.27)} />
        ))}
      </g>
      {/* The water over it all, deepening downward */}
      <rect x={PLANET.cx - PLANET.r} y="296" width={PLANET.r * 2} height={PLANET.r * 2} fill="url(#home-depth)" />
      <g className="home-bubbles" fill="none" stroke="#d9fffb" strokeOpacity="0.7">
        {BUBBLES.map(([x, y, r], i) => (
          <circle key={`${x}-${y}`} cx={x} cy={y} r={r} style={delay(i * 0.55)} />
        ))}
      </g>
    </g>
  );
}

function HomeWorldScene() {
  return (
    <>
      <defs>
        <linearGradient id="home-sky" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2={H}>
          <stop offset="0" stopColor="#060b24" />
          <stop offset="1" stopColor="#123a5c" />
        </linearGradient>
        <radialGradient id="home-ocean" cx="0.5" cy="0" r="0.9">
          <stop offset="0" stopColor="#2fd1c0" />
          <stop offset="0.45" stopColor="#127a8a" />
          <stop offset="1" stopColor="#08304a" />
        </radialGradient>
        <linearGradient id="home-beam" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#5ee7df" stopOpacity="0.45" />
          <stop offset="1" stopColor="#5ee7df" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="home-hull" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#3a58b0" />
          <stop offset="0.5" stopColor="#22377c" />
          <stop offset="1" stopColor="#141f4d" />
        </linearGradient>
        <radialGradient id="home-city-dome" cx="0.5" cy="0.9" r="0.9">
          <stop offset="0" stopColor="#d9fffb" stopOpacity="0.7" />
          <stop offset="1" stopColor="#3fb8c9" stopOpacity="0.35" />
        </radialGradient>
        <linearGradient id="home-depth" gradientUnits="userSpaceOnUse" x1="0" y1="296" x2="0" y2="560">
          <stop offset="0" stopColor="#2fd1c0" stopOpacity="0.4" />
          <stop offset="0.35" stopColor="#127a8a" stopOpacity="0.2" />
          <stop offset="1" stopColor="#08304a" stopOpacity="0.35" />
        </linearGradient>
        <clipPath id="home-sea-clip">
          <circle cx={PLANET.cx} cy={PLANET.cy} r={PLANET.r - 6} />
        </clipPath>
        <EthLogo />
      </defs>
      {/* The sky runs on past the picture's edges, so tall or wide screens see no seam. */}
      <rect x={-W} y={-H * 2} width={W * 3} height={H * 5} fill="url(#home-sky)" />
      <Stars count={80} seed={53} maxY={330} />
      {/* Twin suns */}
      <circle cx="120" cy="80" r="16" fill="#ffd27a" filter="url(#scene-glow)" />
      <circle cx="150" cy="96" r="9" fill="#ffb3c7" filter="url(#scene-glow)" />

      {/* The far side of the planet's rings: it shows past the planet's flanks and goes behind it */}
      <PlanetRings half="back" />

      {/* The ocean planet, coral trees standing on its curve, and the whale city under the waves */}
      <circle cx={PLANET.cx} cy={PLANET.cy} r={PLANET.r} fill="url(#home-ocean)" />
      <WhaleCity />
      {CORAL_TREES.map(([x, size, pink]) => (
        <CoralTree key={x} x={x} size={size} pink={pink === 1} />
      ))}
      <circle cx={PLANET.cx} cy={PLANET.cy} r={PLANET.r + 4} fill="none" stroke="#9ff7ee" strokeOpacity="0.6" strokeWidth="3" />
      {/* The near side of the rings, crossing in front of the planet below the city */}
      <PlanetRings half="front" />

      {/* The landing beam from the starbase's keel down to the sea */}
      <path className="home-beam" d="M392 262 L408 262 L452 312 L348 312 Z" fill="url(#home-beam)" />
      <Starbase />

      {/* A whale coming in to dock */}
      <g transform="translate(150 215)">
        <g className="home-docking">
          <g transform="scale(2.4)">
            <SceneWhale flip />
          </g>
        </g>
      </g>

      {/* Whales flying round their home */}
      {HOME_WHALES.map(whale => (
        <g key={`${whale.y}-${whale.s}`} transform={`translate(0 ${whale.y})`}>
          <g
            className={`home-whale is-${whale.dir}`}
            style={
              {
                '--still-x': `${whale.still}px`,
                animationDuration: `${whale.ms}s`,
                animationDelay: `${-whale.delay * whale.ms * 0.2}s`,
              } as CSSProperties
            }
          >
            <g className="whale-bob" style={delay(whale.delay)}>
              <g transform={`scale(${whale.s})`}>
                <SceneWhale flip={whale.dir === 'right'} />
              </g>
            </g>
          </g>
        </g>
      ))}
    </>
  );
}

const SCENES: Record<SceneId, () => JSX.Element> = {
  battle: BattleScene,
  earth: EarthScene,
  moon: MoonScene,
  home: HomeWorldScene,
};

/** One Easter egg scene, filling the trip's screen. Decorative: the trip's screen-reader caption says what it shows. */
export default function SpaceScene({ trip }: { trip: SceneId }) {
  const Scene = SCENES[trip];
  return (
    <svg
      className={`space-scene is-${trip}`}
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
      focusable="false"
    >
      <SharedDefs />
      <Scene />
    </svg>
  );
}
