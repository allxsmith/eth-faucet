import { useEffect, useRef } from 'react';

interface WarpStar {
  x: number;
  y: number;
  z: number;
}

const STAR_COUNT = 320;

/** A fresh star somewhere ahead, scattered round the line of flight. */
function spawn(spreadX: number, spreadY: number, z = Math.random()): WarpStar {
  return { x: (Math.random() - 0.5) * 2 * spreadX, y: (Math.random() - 0.5) * 2 * spreadY, z: Math.max(z, 0.05) };
}

interface WarpFieldProps {
  /** How long the jump lasts; the stars speed up all the way, then flash. */
  ms: number;
}

/**
 * The warp jump between the page and a scene: stars rush out from the middle
 * of the screen and stretch into streaks as the speed builds, ending in a
 * flash. Drawn on a canvas, a few hundred lines a frame. Decorative, so it's
 * hidden from assistive tech, and it isn't drawn at all with reduced motion
 * (SpaceTrip fades instead).
 */
export function WarpField({ ms }: WarpFieldProps) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const element = canvas.current;
    let context: CanvasRenderingContext2D | null = null;
    try {
      context = element?.getContext('2d') ?? null;
    } catch {
      context = null;
    }
    if (!element || !context) return undefined;
    const draw = context;

    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const width = window.innerWidth;
    const height = window.innerHeight;
    element.width = Math.round(width * ratio);
    element.height = Math.round(height * ratio);
    draw.scale(ratio, ratio);

    // Stars fill the whole screen, tall or wide.
    const reach = Math.min(width, height) * 0.5;
    const spreadX = width / 2 / reach;
    const spreadY = height / 2 / reach;
    const stars = Array.from({ length: STAR_COUNT }, () => spawn(spreadX, spreadY));
    const cx = width / 2;
    const cy = height / 2;
    const start = performance.now();
    let last = start;
    let frame = 0;

    const project = (star: WarpStar) => [cx + (star.x / star.z) * reach, cy + (star.y / star.z) * reach];

    function tick(now: number) {
      const t = Math.min((now - start) / ms, 1);
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      // Speed builds, then rushes: depth per second.
      const speed = 0.5 + 5.5 * t * t;
      // Each streak runs from where the star was a moment ago, so it
      // stretches as the speed builds, whatever the frame rate.
      const trail = 0.04 + 0.12 * t;

      draw.fillStyle = 'rgb(3 5 15 / 0.45)';
      draw.fillRect(0, 0, width, height);
      draw.lineCap = 'round';

      for (let i = 0; i < stars.length; i++) {
        const star = stars[i];
        star.z -= speed * dt;
        if (star.z <= 0.02) {
          stars[i] = spawn(spreadX, spreadY, 1);
          continue;
        }
        const [toX, toY] = project(star);
        const [fromX, fromY] = project({ ...star, z: star.z + trail * speed });
        if (toX < -50 || toX > width + 50 || toY < -50 || toY > height + 50) {
          stars[i] = spawn(spreadX, spreadY, 1);
          continue;
        }
        const near = 1 - star.z;
        draw.strokeStyle = i % 7 === 0 ? `rgb(94 231 223 / ${0.4 + near * 0.6})` : `rgb(230 238 255 / ${0.45 + near * 0.55})`;
        draw.lineWidth = 0.8 + near * 2.4;
        draw.beginPath();
        draw.moveTo(fromX, fromY);
        draw.lineTo(toX, toY);
        draw.stroke();
      }

      // The flash as the jump ends.
      if (t > 0.82) {
        draw.fillStyle = `rgb(220 240 255 / ${((t - 0.82) / 0.18) * 0.5})`;
        draw.fillRect(0, 0, width, height);
      }
      if (t < 1) frame = requestAnimationFrame(tick);
    }

    draw.fillStyle = '#03050f';
    draw.fillRect(0, 0, width, height);
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [ms]);

  return <canvas ref={canvas} className="warp-field" aria-hidden="true" />;
}
