'use client';

import { LogOut } from 'lucide-react';
import { TwoFactorSetup } from '@/features/settings/two-factor-setup';
import { Logo } from './logo';

/**
 * Shown instead of the admin portal when Settings > Security requires two-step sign-in for this account and it is not
 * set up yet. The API refuses everything else until it is, so this is the only way in.
 */
export function SetUpTwoFactor({ name, onSignOut }: { name: string; onSignOut: () => void }) {
  const first = name.trim().split(/\s+/)[0] ?? '';
  return (
    <div className="flex min-h-dvh flex-col bg-plane">
      <header className="flex items-center justify-between gap-3 px-5 pt-3 sm:px-8">
        <Logo />
        <button
          type="button"
          onClick={onSignOut}
          className="inline-flex h-10 items-center gap-2 rounded-xl px-3 text-sm font-semibold text-stone-600 transition hover:bg-sand-100 hover:text-ink"
        >
          <LogOut className="size-4" aria-hidden />
          Sign out
        </button>
      </header>
      <main className="flex flex-1 items-center justify-center px-5 py-10 sm:px-8">
        <div className="w-full max-w-[620px] animate-fade-in">
          <p className="text-sm font-semibold text-brand-700">{first ? `One more step, ${first}` : 'One more step'}</p>
          <h1 className="mt-1 text-[28px] font-semibold leading-tight text-ink">Set up two-step sign-in</h1>
          <p className="mt-2 text-stone-600">
            Your administrator requires a code from your phone after your password. Set it up once; from then on you type the code your app shows each time you
            sign in.
          </p>
          <div className="mt-6 rounded-2xl border border-stone-200/80 bg-surface p-5 shadow-soft">
            <TwoFactorSetup onDone={() => undefined} />
          </div>
        </div>
      </main>
    </div>
  );
}
