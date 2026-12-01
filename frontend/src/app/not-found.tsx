import { TopoLines } from '@/components/decor/topo-lines';
import { BrandMark } from '@/components/layout/logo';
import { ButtonLink } from '@/components/ui/button';

export default function NotFound() {
  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-center overflow-hidden bg-brand-950 px-4 text-center text-white">
      <TopoLines className="absolute inset-0 h-full w-full text-white/[0.05]" animate={false} centers={[{ x: 600, y: 400, seed: 2.6 }]} rings={10} />
      <div className="relative flex flex-col items-center">
        <BrandMark className="size-14" framed />
        <p className="tabular mt-8 font-display text-7xl font-semibold text-sun-300">404</p>
        <h1 className="mt-3 text-2xl font-semibold">This place isn&apos;t on our map</h1>
        <p className="mt-2 max-w-sm text-white/65">The page may have moved, or the link is mistyped.</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <ButtonLink href="/" variant="light">
            Back home
          </ButtonLink>
          <ButtonLink href="/explore" className="bg-sun-400 text-brand-950 hover:bg-sun-300">
            Explore the map
          </ButtonLink>
        </div>
      </div>
    </div>
  );
}
