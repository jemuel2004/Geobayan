'use client';

import { LogOut } from 'lucide-react';
import { NewPasswordForm } from '@/features/settings/new-password-form';
import { Logo } from './logo';

/**
 * Shown instead of the admin portal after signing in with a password an administrator set (a new account or a reset).
 * The API refuses everything else until a new password is chosen, so this is the only way in.
 */
export function ChoosePassword({ name, onSignOut }: { name: string; onSignOut: () => void }) {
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
        <div className="w-full max-w-[520px] animate-fade-in">
          <p className="text-sm font-semibold text-brand-700">{first ? `Welcome, ${first}` : 'Welcome'}</p>
          <h1 className="mt-1 text-[28px] font-semibold leading-tight text-ink">Choose your own password</h1>
          <p className="mt-2 text-stone-600">
            The password you signed in with was set by an administrator. Choose one that only you know to continue.
          </p>
          <div className="mt-6 rounded-2xl border border-stone-200/80 bg-surface p-5 shadow-soft">
            <NewPasswordForm currentLabel="Password you just signed in with" submitLabel="Save and continue" />
          </div>
        </div>
      </main>
    </div>
  );
}
