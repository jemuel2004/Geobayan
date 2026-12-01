'use client';

import { settingValue, usePublicConfig } from '@/lib/hooks';

/** LGU announcement (Settings > Public portal), shown in the home hero when set. */
export function AnnouncementChip() {
  const { data } = usePublicConfig();
  const text = settingValue<string>(data?.data, 'portal.announcement', '');
  if (!text) return null;
  return (
    <p className="mb-6 max-w-xl rounded-lg border-l-2 border-sun-300 bg-white/[0.06] px-4 py-2.5 text-sm text-white/90">
      <span className="sr-only">Announcement: </span>
      {text}
    </p>
  );
}
