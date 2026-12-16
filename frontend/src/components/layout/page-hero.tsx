import clsx from 'clsx';
import type { ReactNode } from 'react';
import { CoastEdge } from '@/components/decor/coast-edge';

/**
 * Opens an inner public page: the sea of the 3D model (the header floats on it) down to a real coast, where the page
 * begins. The title is not animated, so it shows at once.
 */
export function PageHero({
  title,
  description,
  picture,
  children,
}: {
  title: ReactNode;
  description?: ReactNode;
  /** Beside the text on wide screens, between the description and the rest on others. */
  picture?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section data-sea="" className={clsx('relative overflow-x-clip pt-[104px] sm:pt-32', picture ? 'pb-[clamp(104px,12.5vw,240px)]' : 'pb-[clamp(92px,10vw,190px)]')}>
      <CoastEdge />
      <div className={clsx('relative mx-auto max-w-7xl px-4 sm:px-6', picture && 'lg:grid lg:grid-cols-2 lg:grid-rows-[auto_1fr] lg:gap-x-14')}>
        <div>
          <h1 className="max-w-3xl text-balance text-[min(9.4vw,56px)] font-semibold leading-[1.04] tracking-[-0.03em] text-ink">{title}</h1>
          {description ? <p className="mt-4 max-w-xl text-[17px] leading-relaxed text-stone-600 sm:text-lg sm:leading-relaxed">{description}</p> : null}
        </div>
        {picture ? <div className="has-[[data-failed]]:hidden max-lg:mt-4 lg:col-start-2 lg:row-span-2 lg:row-start-1">{picture}</div> : null}
        {children ? <div>{children}</div> : null}
      </div>
    </section>
  );
}
