import clsx from 'clsx';
import coast from './coast.json';

/** Strength of the lines in the water, from the shore outwards. */
const DEPTH_INK = [0.36, 0.24, 0.15, 0.08];

/**
 * The shore where a page's sea ends and its land begins: 255 km of real coast, Ilocos from Pangasinan up to Ilocos
 * Norte with the West Philippine Sea above it, and lines at equal distances as on a nautical chart. The land is the
 * page itself. Data: scripts/build-coast.mjs. Small screens show the middle of it instead of a tiny whole.
 */
export function CoastEdge({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden
      viewBox={`0 0 ${coast.width} ${coast.height}`}
      className={clsx('pointer-events-none absolute -bottom-px left-1/2 h-auto w-full min-w-[920px] -translate-x-1/2', className)}
    >
      <path d={`${coast.coast}V${coast.height + 9}H-60Z`} fill="var(--color-plane)" />
      <g fill="none" className="stroke-brand-600 dark:stroke-brand-300">
        {coast.waters.map((line, i) => (
          <path key={i} d={line} strokeOpacity={DEPTH_INK[i]} vectorEffect="non-scaling-stroke" />
        ))}
        <path d={coast.coast} strokeOpacity={0.55} strokeWidth={1.1} vectorEffect="non-scaling-stroke" />
      </g>
    </svg>
  );
}
