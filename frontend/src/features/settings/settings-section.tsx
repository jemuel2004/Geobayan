'use client';

import { Lock } from 'lucide-react';
import { EmptyState } from '@/components/ui/feedback';
import { useAuth } from '@/lib/auth';
import type { SettingsSlug } from './section-slugs';
import { sectionBySlug } from './sections';
import { AnalysisSection } from './sections/analysis-section';
import { BrandingSection } from './sections/branding-section';
import { CategoriesSection } from './sections/categories-section';
import { DataQualitySection } from './sections/data-quality-section';
import { MaintenanceSection } from './sections/maintenance-section';
import { MapSection } from './sections/map-section';
import { PasswordSection } from './sections/password-section';
import { PortalSection } from './sections/portal-section';
import { ProfileSection } from './sections/profile-section';
import { SecuritySection } from './sections/security-section';

const VIEWS: Record<SettingsSlug, () => React.JSX.Element | null> = {
  profile: ProfileSection,
  password: PasswordSection,
  branding: BrandingSection,
  portal: PortalSection,
  map: MapSection,
  analysis: AnalysisSection,
  categories: CategoriesSection,
  'data-quality': DataQualitySection,
  security: SecuritySection,
  maintenance: MaintenanceSection,
};

export function SettingsSection({ slug }: { slug: SettingsSlug }) {
  const { can } = useAuth();
  if (sectionBySlug(slug)?.adminOnly && !can('admin')) {
    return (
      <EmptyState icon={<Lock />} title="Administrators only" className="rounded-2xl border border-stone-200 bg-surface">
        Ask an administrator to run these tasks.
      </EmptyState>
    );
  }
  const View = VIEWS[slug];
  return <View />;
}
