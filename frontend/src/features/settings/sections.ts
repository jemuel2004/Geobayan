import { Globe, KeyRound, Layers, ListChecks, Map as MapIcon, Palette, ShieldCheck, Target, UserRound, Wrench, type LucideIcon } from 'lucide-react';
import type { Accent } from '@/components/ui/icon-tile';
import type { SettingsSlug } from './section-slugs';

export interface SettingsSection {
  slug: SettingsSlug;
  label: string;
  /** One line under the title; also shown in the side navigation. */
  description: string;
  icon: LucideIcon;
  accent: Accent;
  group: 'Account' | 'System';
  /** Hidden from non-administrators (others see System sections read-only). */
  adminOnly?: boolean;
}

export const SETTINGS_SECTIONS: SettingsSection[] = [
  { slug: 'profile', label: 'My profile', description: 'Photo, name and office', icon: UserRound, accent: 'ocean', group: 'Account' },
  { slug: 'password', label: 'Password', description: 'Password, two-step sign-in and devices', icon: KeyRound, accent: 'sun', group: 'Account' },
  { slug: 'branding', label: 'Branding', description: 'Logo and site name', icon: Palette, accent: 'coral', group: 'System' },
  { slug: 'portal', label: 'Public portal', description: 'Availability and notice', icon: Globe, accent: 'ocean', group: 'System' },
  { slug: 'map', label: 'Map', description: 'Basemap and starting view', icon: MapIcon, accent: 'leaf', group: 'System' },
  { slug: 'analysis', label: 'Analysis', description: 'Underserved Index', icon: Target, accent: 'coral', group: 'System' },
  { slug: 'categories', label: 'Categories', description: 'Radius and thresholds', icon: Layers, accent: 'ube', group: 'System' },
  { slug: 'data-quality', label: 'Data quality', description: 'Duplicate detection', icon: ListChecks, accent: 'leaf', group: 'System' },
  { slug: 'security', label: 'Security', description: 'Sign-in protection and sessions', icon: ShieldCheck, accent: 'ocean', group: 'System', adminOnly: true },
  { slug: 'maintenance', label: 'Maintenance', description: 'Recompute derived data', icon: Wrench, accent: 'sand', group: 'System', adminOnly: true },
];

export const sectionBySlug = (slug: string) => SETTINGS_SECTIONS.find((s) => s.slug === slug);
