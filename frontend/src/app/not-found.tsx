import Link from 'next/link';
import { CoastEdge } from '@/components/decor/coast-edge';
import { Logo } from '@/components/layout/logo';
import { ButtonLink } from '@/components/ui/button';
import { ThemeToggle } from '@/components/ui/theme-toggle';

/** An address that leads nowhere: open sea, at coordinates that no map has. */
export default function NotFound() {
  return (
    <div data-sea="" className="relative flex min-h-dvh flex-col overflow-clip">
      <CoastEdge />
      <header className="relative mx-auto flex h-20 w-full max-w-7xl items-center px-4 sm:px-6">
        <Link href="/" aria-label="GeoBayan home">
          <Logo />
        </Link>
        <ThemeToggle className="ml-auto" />
      </header>
      <main className="relative mx-auto grid w-full max-w-7xl flex-1 content-center items-center gap-x-14 gap-y-8 px-4 pb-[clamp(130px,17vw,280px)] pt-4 sm:px-6 lg:grid-cols-[1.1fr_1fr]">
        <div>
          <h1 className="max-w-xl text-balance text-[min(9.4vw,56px)] font-semibold leading-[1.04] tracking-[-0.03em] text-ink">This place isn’t on our map</h1>
          <p className="mt-4 max-w-md text-[17px] leading-relaxed text-stone-600 sm:text-lg">The page may have moved, or the link is mistyped.</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <ButtonLink href="/explore" size="lg">
              Explore the map
            </ButtonLink>
            <ButtonLink href="/" size="lg" variant="secondary">
              Back home
            </ButtonLink>
          </div>
        </div>
        <Nowhere />
      </main>
    </div>
  );
}

const DEGREES = [70, 150, 230, 310, 390];

function Nowhere() {
  return (
    <svg viewBox="0 0 460 460" role="img" aria-label="Error 404" className="mx-auto h-auto w-[min(62vw,260px)] max-lg:order-first lg:w-full lg:max-w-[460px]" fill="none">
      <g className="stroke-brand-600/25 dark:stroke-brand-300/25">
        {DEGREES.map((v) => (
          <path key={v} d={`M${v} 34V426M34 ${v}H426`} />
        ))}
      </g>
      <g className="stroke-brand-600 dark:stroke-brand-300">
        <circle cx="230" cy="230" r="92" strokeDasharray="3 7" strokeLinecap="round" strokeWidth="2" />
        <path d="M230 34V196M230 264V426M34 230H196M264 230H426" strokeWidth="1.5" />
      </g>
      <path d="M222 222l16 16M238 222l-16 16" className="stroke-coral-600 dark:stroke-coral-400" strokeWidth="3.5" strokeLinecap="round" />
      <g className="tabular fill-ink font-display text-[30px] font-semibold dark:fill-[#e8f1ef] lg:text-[22px]">
        <text x="242" y="56">
          404° N
        </text>
        <text x="426" y="220" textAnchor="end">
          404° E
        </text>
      </g>
    </svg>
  );
}
