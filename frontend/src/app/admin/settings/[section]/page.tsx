import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { isSettingsSlug, SETTINGS_SLUGS } from '@/features/settings/section-slugs';
import { SettingsSection } from '@/features/settings/settings-section';
import { sectionBySlug } from '@/features/settings/sections';

// Every section is pre-rendered; unknown sections are a 404.
export const dynamicParams = false;

export function generateStaticParams() {
  return SETTINGS_SLUGS.map((section) => ({ section }));
}

export async function generateMetadata({ params }: { params: Promise<{ section: string }> }): Promise<Metadata> {
  const { section } = await params;
  return { title: `${sectionBySlug(section)?.label ?? 'Settings'} · Settings` };
}

export default async function SettingsSectionPage({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  if (!isSettingsSlug(section)) notFound();
  return <SettingsSection slug={section} />;
}
