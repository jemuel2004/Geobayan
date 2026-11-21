import { GraduationCap, HeartPulse, Navigation } from 'lucide-react';
import Link from 'next/link';
import { CountUp } from '@/components/motion/count-up';
import { IconTile } from '@/components/ui/icon-tile';

/** Organic island outline. */
function blob(cx: number, cy: number, r: number, seed: number): string {
  let d = '';
  for (let i = 0; i <= 72; i += 1) {
    const t = (i / 72) * Math.PI * 2;
    const k = 1 + 0.22 * Math.sin(3 * t + seed) + 0.12 * Math.sin(5 * t + seed * 1.9) + 0.06 * Math.sin(9 * t + seed);
    d += `${i ? 'L' : 'M'}${(cx + Math.cos(t) * r * k).toFixed(1)} ${(cy + Math.sin(t) * r * k * 0.82).toFixed(1)}`;
  }
  return `${d}Z`;
}

function Pin({ left, top, color, delay = 0 }: { left: string; top: string; color: string; delay?: number }) {
  return (
    <span className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left, top }} aria-hidden>
      <span className={`absolute inset-0 rounded-full ${color} animate-ping-slow`} style={{ animationDelay: `${delay}ms` }} />
      <span className={`relative block size-3.5 rounded-full ${color} ring-[3px] ring-white/90 shadow-lg`} />
    </span>
  );
}

/**
 * Decorative "living map" for the hero. The illustration is abstract; the
 * floating cards show real counts from the published data.
 */
export function HeroVisual({ health, schools }: { health: number | null; schools: number | null }) {
  return (
    <div className="relative mx-auto aspect-[5/4] w-full max-w-[540px]">
      <div className="absolute inset-0 rounded-[2.5rem] bg-white/[0.06] ring-1 ring-inset ring-white/15 backdrop-blur-sm" />
      <svg viewBox="0 0 500 400" className="absolute inset-0 h-full w-full" aria-hidden>
        <defs>
          <pattern id="hv-dots" width="18" height="18" patternUnits="userSpaceOnUse">
            <circle cx="1.5" cy="1.5" r="1.1" fill="rgba(255,255,255,0.14)" />
          </pattern>
          <linearGradient id="hv-land" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#36a2ab" stopOpacity="0.55" />
            <stop offset="1" stopColor="#116977" stopOpacity="0.35" />
          </linearGradient>
        </defs>
        <rect x="14" y="14" width="472" height="372" rx="34" fill="url(#hv-dots)" />
        <path d={blob(185, 185, 100, 1.2)} fill="url(#hv-land)" stroke="rgba(167,220,223,0.55)" strokeWidth="1.5" />
        <path d={blob(350, 262, 66, 2.7)} fill="url(#hv-land)" stroke="rgba(167,220,223,0.45)" strokeWidth="1.5" />
        <path d={blob(372, 120, 36, 4.1)} fill="url(#hv-land)" stroke="rgba(167,220,223,0.4)" strokeWidth="1.5" />
        {/* barangay boundaries */}
        <g stroke="rgba(255,255,255,0.18)" strokeWidth="1" fill="none">
          <path d="M120 150 C 160 170, 200 160, 250 190" />
          <path d="M175 100 C 170 150, 190 210, 165 265" />
          <path d="M215 115 C 230 160, 250 200, 240 250" />
        </g>
        {/* route from a resident to the nearest service */}
        <path d="M128 222 C 150 200, 175 175, 212 150" stroke="#ffc21a" strokeWidth="2.5" strokeDasharray="7 7" fill="none" strokeLinecap="round" />
        <circle cx="128" cy="222" r="6" fill="#ffc21a" stroke="#061f24" strokeWidth="2" />
      </svg>
      <Pin left="42.5%" top="37.5%" color="bg-coral-400" />
      <Pin left="31%" top="30%" color="bg-sun-300" delay={600} />
      <Pin left="52%" top="58%" color="bg-leaf-300" delay={1200} />
      <Pin left="71%" top="64%" color="bg-coral-400" delay={900} />
      <Pin left="75%" top="30%" color="bg-ube-300" delay={300} />

      <div className="absolute -right-3 top-8 w-52 animate-float rounded-2xl bg-white p-3 text-ink shadow-lift sm:-right-6">
        <div className="flex items-center gap-3">
          <IconTile icon={<HeartPulse />} accent="coral" size="sm" />
          <div>
            <p className="text-xs text-stone-500">Health facilities</p>
            <p className="text-lg font-semibold leading-tight">
              <CountUp value={health} />
            </p>
          </div>
        </div>
      </div>
      <div className="absolute -left-3 bottom-14 w-48 animate-float-slow rounded-2xl bg-white p-3 text-ink shadow-lift sm:-left-8">
        <div className="flex items-center gap-3">
          <IconTile icon={<GraduationCap />} accent="ube" size="sm" />
          <div>
            <p className="text-xs text-stone-500">Schools mapped</p>
            <p className="text-lg font-semibold leading-tight">
              <CountUp value={schools} />
            </p>
          </div>
        </div>
      </div>
      <Link
        href="/explore"
        className="absolute bottom-5 right-6 inline-flex animate-float items-center gap-2 rounded-full bg-brand-950/80 px-3.5 py-2 text-xs font-semibold text-white ring-1 ring-white/20 backdrop-blur transition hover:bg-brand-900"
        style={{ animationDelay: '1.5s' }}
      >
        <Navigation className="size-3.5 text-sun-300" aria-hidden />
        Find the nearest service
      </Link>
    </div>
  );
}
