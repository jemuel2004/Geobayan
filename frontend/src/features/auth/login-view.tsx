'use client';

import { Eye, EyeOff, LoaderCircle } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { TopoLines } from '@/components/decor/topo-lines';
import { Logo } from '@/components/layout/logo';
import { Alert } from '@/components/ui/feedback';
import { errorMessage, useApi } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatNumber } from '@/lib/format';
import type { Overview } from '@/lib/types';

/** Only allow redirects back into the admin portal (no open redirects). */
function safeNext(value: string | null): string {
  return value && value.startsWith('/admin') && !value.startsWith('//') ? value : '/admin';
}

const inputClass =
  'h-12 w-full rounded-xl border border-stone-300 bg-white px-4 text-[15px] text-ink transition placeholder:text-stone-400 hover:border-stone-400 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100';

export function LoginView() {
  const { login, status } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get('next'));
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // The brand panel quotes the live national figures instead of feature bullets.
  const { data: summary } = useApi<{ data: Overview }>('/public/summary');
  const totals = summary?.data.totals;

  useEffect(() => {
    if (status === 'authenticated') router.replace(next);
  }, [status, next, router]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await login(email, password);
      router.replace(next);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-dvh bg-plane">
      {/* ------------------------------------------------------ brand panel */}
      <aside className="relative hidden w-[46%] flex-col justify-between overflow-hidden bg-brand-950 p-12 text-white lg:flex xl:p-16">
        <TopoLines
          className="absolute inset-0 h-full w-full text-white/[0.05]"
          animate={false}
          centers={[
            { x: 900, y: 180, seed: 2.1 },
            { x: 200, y: 760, seed: 5.3 },
          ]}
          rings={9}
        />

        <Link href="/" className="relative w-fit">
          <Logo light />
        </Link>

        <div className="relative max-w-md">
          <p className="text-sm font-semibold text-sun-300">LGU workspace</p>
          <h2 className="mt-4 text-5xl font-semibold leading-[1.04] tracking-[-0.03em]">
            Plan services where people <span className="text-sun-300">are.</span>
          </h2>
          <p className="mt-5 text-lg leading-relaxed text-white/70">
            Import facility data, measure how far each barangay is from the services it needs, and see where to build next.
          </p>
          {totals ? (
            <dl className="mt-10 grid grid-cols-2 gap-6 border-t border-white/10 pt-6">
              <div>
                <dt className="text-sm text-white/55">Facilities mapped</dt>
                <dd className="tabular mt-1 font-display text-3xl font-semibold">{formatNumber(totals.facilities)}</dd>
              </div>
              <div>
                <dt className="text-sm text-white/55">Barangays</dt>
                <dd className="tabular mt-1 font-display text-3xl font-semibold">{formatNumber(totals.barangays)}</dd>
              </div>
            </dl>
          ) : null}
        </div>

        <p className="relative text-xs text-white/45">GeoBayan · Spatial decision support for Philippine LGUs</p>
      </aside>

      {/* ------------------------------------------------------------- form */}
      <main className="flex flex-1 items-center justify-center px-5 py-12 sm:px-8">
        <div className="w-full max-w-[400px]">
          <Link href="/" className="mb-10 flex w-fit lg:hidden">
            <Logo />
          </Link>

          <h1 className="text-[32px] font-semibold leading-tight text-ink">Sign in</h1>
          <p className="mt-1.5 text-stone-600">Use the account your LGU administrator created for you.</p>

          <form onSubmit={submit} className="mt-8 space-y-5">
            {error ? <Alert tone="danger">{error}</Alert> : null}
            <div className="space-y-1.5">
              <label htmlFor="email" className="block text-sm font-semibold text-stone-700">
                Email
              </label>
              <input
                id="email"
                type="email"
                autoComplete="username"
                inputMode="email"
                required
                placeholder="you@lgu.gov.ph"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={inputClass}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="password" className="block text-sm font-semibold text-stone-700">
                Password
              </label>
              <div className="relative">
                <input
                  id="password"
                  type={show ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={`${inputClass} pr-12`}
                />
                <button
                  type="button"
                  onClick={() => setShow((s) => !s)}
                  className="absolute right-1.5 top-1/2 flex size-10 -translate-y-1/2 items-center justify-center rounded-lg text-stone-500 transition hover:bg-sand-100 hover:text-stone-800"
                  aria-label={show ? 'Hide password' : 'Show password'}
                  aria-pressed={show}
                >
                  {show ? <EyeOff className="size-[18px]" /> : <Eye className="size-[18px]" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand-700 text-[15px] font-semibold text-white transition hover:bg-brand-800 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {busy ? <LoaderCircle className="size-5 animate-spin" aria-hidden /> : null}
              {busy ? 'Signing in…' : 'Sign in'}
            </button>
          </form>

          <p className="mt-6 text-sm text-stone-500">
            No account yet? Ask your LGU&apos;s GeoBayan administrator.
          </p>
          <p className="mt-10 border-t border-sand-200 pt-6 text-sm">
            <Link href="/" className="-my-2 inline-block py-2 font-semibold text-brand-700 underline-offset-4 hover:underline">
              Back to the public portal
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
