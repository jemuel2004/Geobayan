import { Building2, Bus, Droplets, GraduationCap, HeartPulse, Landmark, Siren, Store, Users } from 'lucide-react';
import type { ReactNode } from 'react';
import { OTHER, SERIES } from '@/lib/palette';

export const GROUP_ICONS: Record<string, ReactNode> = {
  health: <HeartPulse className="size-4" aria-hidden />,
  education: <GraduationCap className="size-4" aria-hidden />,
  safety: <Siren className="size-4" aria-hidden />,
  government: <Landmark className="size-4" aria-hidden />,
  commerce: <Store className="size-4" aria-hidden />,
  transport: <Bus className="size-4" aria-hidden />,
  utilities: <Droplets className="size-4" aria-hidden />,
  social: <Users className="size-4" aria-hidden />,
};

export const groupIcon = (code: string) => GROUP_ICONS[code] ?? <Building2 className="size-4" aria-hidden />;

export const DEFAULT_HIGHLIGHT = ['health', 'education', 'safety'];
export const MAX_HIGHLIGHT = 3;

/** Color of a group given the current highlight slots (slot by position, gray otherwise). */
export function groupColor(code: string, highlight: (string | null)[]): string {
  const i = highlight.indexOf(code);
  return i >= 0 && i < MAX_HIGHLIGHT ? SERIES[i]! : OTHER;
}

/**
 * Toggles a group while keeping survivors' slots (a removed group frees its
 * slot; a new group takes the first free slot), so colors follow the entity.
 */
export function toggleHighlight(highlight: (string | null)[], code: string): (string | null)[] {
  const idx = highlight.indexOf(code);
  if (idx >= 0) {
    const next = [...highlight];
    next[idx] = null;
    return next;
  }
  const free = highlight.indexOf(null);
  if (free >= 0) {
    const next = [...highlight];
    next[free] = code;
    return next;
  }
  if (highlight.length < MAX_HIGHLIGHT) return [...highlight, code];
  return highlight; // all three slots in use
}
