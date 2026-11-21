import { redirect } from 'next/navigation';

/** /admin/settings opens the first section. */
export default function SettingsIndexPage() {
  redirect('/admin/settings/profile');
}
