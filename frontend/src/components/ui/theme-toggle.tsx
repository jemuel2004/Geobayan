'use client';

import clsx from 'clsx';
import { Monitor, Moon, Sun } from 'lucide-react';
import { chooseTheme, useTheme, type ThemeChoice } from '@/lib/theme';

/** One tap between day and night. The icon is the theme it switches to. */
export function ThemeToggle({ className }: { className?: string }) {
  const { theme } = useTheme();
  const label = theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
  return (
    <button
      type="button"
      onClick={() => chooseTheme(theme === 'dark' ? 'light' : 'dark')}
      aria-label={label}
      title={label}
      className={clsx(
        'grid size-9 shrink-0 place-items-center rounded-lg text-stone-600 transition-colors hover:bg-ink/[0.07] hover:text-ink focus-visible:outline-2 focus-visible:outline-brand-400 pointer-coarse:size-10',
        className,
      )}
    >
      {/* Both icons are there; the stylesheet shows the right one, so nothing jumps while the page starts. */}
      <Moon className="col-start-1 row-start-1 size-[18px] transition-transform duration-500 ease-(--ease-out-soft) dark:-rotate-90 dark:scale-0" aria-hidden />
      <Sun className="col-start-1 row-start-1 size-[18px] rotate-90 scale-0 transition-transform duration-500 ease-(--ease-out-soft) dark:rotate-0 dark:scale-100" aria-hidden />
    </button>
  );
}

const CHOICES: { value: ThemeChoice; label: string; icon: typeof Sun }[] = [
  { value: 'system', label: 'Device', icon: Monitor },
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
];

/** The three choices, for menus and the footer. "Device" follows the phone or computer. */
export function ThemeChoices({ tone = 'surface', className }: { tone?: 'surface' | 'panel'; className?: string }) {
  const { choice } = useTheme();
  const panel = tone === 'panel';
  return (
    <div
      role="radiogroup"
      aria-label="Theme"
      className={clsx('inline-flex rounded-lg p-0.5 ring-1 ring-inset', panel ? 'bg-white/[0.06] ring-white/10' : 'bg-sand-100 ring-sand-200', className)}
    >
      {CHOICES.map(({ value, label, icon: Icon }) => {
        const on = choice === value;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => chooseTheme(value)}
            className={clsx(
              'inline-flex flex-1 items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors pointer-coarse:min-h-10',
              panel ? (on ? 'bg-white/15 text-white' : 'text-white/60 hover:text-white') : on ? 'bg-raised text-ink shadow-xs' : 'text-stone-500 hover:text-ink',
            )}
          >
            <Icon className="size-3.5" aria-hidden />
            {label}
          </button>
        );
      })}
    </div>
  );
}
