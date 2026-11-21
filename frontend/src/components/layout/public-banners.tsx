'use client';

import { Megaphone } from 'lucide-react';
import { settingValue, usePublicConfig } from '@/lib/hooks';

/** LGU announcement (Settings > Public portal), shown in the home hero when set. */
export function AnnouncementChip() {
  const { data } = usePublicConfig();
  const text = settingValue<string>(data?.data, 'portal.announcement', '');
  if (!text) return null;
  return (
    <p className="inline-flex max-w-xl items-center gap-2 rounded-2xl bg-white/10 px-3.5 py-2 text-sm text-white/90 ring-1 ring-inset ring-white/15 backdrop-blur">
      <Megaphone className="size-4 shrink-0 text-sun-300" aria-hidden />
      {text}
    </p>
  );
}
