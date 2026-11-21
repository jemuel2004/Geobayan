import clsx from 'clsx';

/** Deterministic irregular closed ring, like a contour line on a topographic map. */
function ring(cx: number, cy: number, r: number, seed: number, wobble: number): string {
  const steps = 96;
  let d = '';
  for (let i = 0; i <= steps; i += 1) {
    const t = (i / steps) * Math.PI * 2;
    const k =
      1 +
      wobble *
        (Math.sin(3 * t + seed) * 0.5 + Math.sin(5 * t + seed * 1.7) * 0.28 + Math.sin(2 * t + seed * 2.3) * 0.22);
    const x = cx + Math.cos(t) * r * k;
    const y = cy + Math.sin(t) * r * k * 0.78;
    d += `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  return `${d}Z`;
}

export interface TopoCenter {
  x: number;
  y: number;
  seed: number;
}

const DEFAULT_CENTERS: TopoCenter[] = [
  { x: 930, y: 260, seed: 1.3 },
  { x: 240, y: 640, seed: 4.1 },
];

/**
 * Animated topographic contour lines - the cartographic signature of the
 * GeoBayan look. Purely decorative (aria-hidden).
 */
export function TopoLines({
  className,
  centers = DEFAULT_CENTERS,
  rings = 9,
  spacing = 34,
  animate = true,
}: {
  className?: string;
  centers?: TopoCenter[];
  rings?: number;
  spacing?: number;
  animate?: boolean;
}) {
  const paths: { d: string; i: number }[] = [];
  centers.forEach((c, ci) => {
    for (let i = 0; i < rings; i += 1) {
      paths.push({ d: ring(c.x, c.y, 40 + i * spacing, c.seed + i * 0.35, 0.18 + i * 0.012), i: i + ci * rings });
    }
  });
  return (
    <svg
      viewBox="0 0 1200 800"
      preserveAspectRatio="xMidYMid slice"
      className={clsx('pointer-events-none', animate && 'topo-draw', className)}
      aria-hidden
    >
      <g className={animate ? 'topo-drift' : undefined}>
        {paths.map((p) => (
          <path
            key={p.i}
            d={p.d}
            pathLength={1}
            fill="none"
            stroke="currentColor"
            strokeWidth={1.1}
            style={animate ? { animationDelay: `${p.i * 70}ms` } : undefined}
          />
        ))}
      </g>
    </svg>
  );
}
