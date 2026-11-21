'use client';

import clsx from 'clsx';
import { useEffect, useState } from 'react';
import { mediaUrl } from '@/lib/config';

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1]![0] : '')).toUpperCase() || '?';
}

/**
 * Profile picture (stored at up to 1024 × 1024, so it stays sharp on high-DPI
 * screens), or initials on a gradient when there is none.
 */
export function UserAvatar({
  name,
  avatarId,
  className,
  fallbackClassName = 'bg-gradient-to-br from-sun-300 to-coral-500',
}: {
  name: string;
  avatarId?: string | null;
  className?: string;
  fallbackClassName?: string;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [avatarId]);

  if (avatarId && !failed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- served by the API at full resolution
      <img
        src={mediaUrl(avatarId)}
        alt=""
        className={clsx('shrink-0 rounded-full bg-sand-100 object-cover', className)}
        onError={() => setFailed(true)}
        decoding="async"
        draggable={false}
      />
    );
  }
  return (
    <span aria-hidden className={clsx('inline-flex shrink-0 items-center justify-center rounded-full font-bold text-white', fallbackClassName, className)}>
      {initials(name)}
    </span>
  );
}
