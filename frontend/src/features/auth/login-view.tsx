'use client';

import clsx from 'clsx';
import { ArrowLeft, Eye, EyeOff, LoaderCircle } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState, ViewTransition, type CSSProperties, type FormEvent } from 'react';
import { TopoLines } from '@/components/decor/topo-lines';
import { Logo } from '@/components/layout/logo';
import { CountUp } from '@/components/motion/count-up';
import { PAGE_ENTER, PAGE_EXIT, SIGN_IN } from '@/components/motion/page-transition';
import { ButtonLink } from '@/components/ui/button';
import { Alert } from '@/components/ui/feedback';
import { errorMessage, useApi } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { Overview } from '@/lib/types';

/** Only allow redirects back into the admin portal (no open redirects). */
function safeNext(value: string | null): string {
  return value && value.startsWith('/admin') && !value.startsWith('//') ? value : '/admin';
}

const inputClass =
  'h-12 w-full rounded-xl border border-stone-300 bg-white px-4 text-[15px] text-ink transition placeholder:text-stone-400 hover:border-stone-400 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100';

/** How long the welcome shows before the panel opens into the portal. */
const WELCOME_MS = 700;

/** Position in the arrival sequence of a .gb-rise element (globals.css: 55ms apart). */
const step = (i: number) => ({ '--i': i }) as CSSProperties;

/** A ring and a tick that draw themselves (globals.css .gb-check). */
function SuccessMark() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" className="gb-check size-5 shrink-0" aria-hidden>
      <circle cx="12" cy="12" r="9.25" pathLength={1} />
      <path d="M7.75 12.25l2.9 2.9 5.6-5.9" pathLength={1} />
    </svg>
  );
}

type Phase = 'idle' | 'busy' | 'done';

export function LoginView() {
  const { login, status } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get('next'));
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [firstName, setFirstName] = useState('');
  const [shake, setShake] = useState(false);
  // The brand panel quotes the live national figures instead of feature bullets.
  const { data: summary } = useApi<{ data: Overview }>('/public/summary');
  const totals = summary?.data.totals;

  // Opened with a session already running: straight into the portal, with the same hand-over as signing in.
  useEffect(() => {
    if (status === 'authenticated' && phase === 'idle') router.replace(next, { transitionTypes: [SIGN_IN] });
  }, [status, phase, next, router]);

  // Fetch the portal page while the person types, so it is ready the moment the password is accepted.
  useEffect(() => {
    router.prefetch(next);
  }, [router, next]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (phase !== 'idle') return;
    setError(null);
    setPhase('busy');
    try {
      const user = await login(email, password);
      setFirstName(user.fullName.trim().split(/\s+/)[0] ?? '');
      setPhase('done');
      // A moment to read the welcome, then the panel opens into the portal (see admin-shell.tsx).
      await new Promise((resolve) => setTimeout(resolve, WELCOME_MS));
      router.replace(next, { transitionTypes: [SIGN_IN] });
    } catch (err) {
      setError(errorMessage(err));
      setShake(true);
      setPhase('idle');
    }
  };

  return (
    <ViewTransition enter={PAGE_ENTER} exit={PAGE_EXIT} default="none">
      <div className="flex min-h-dvh bg-plane">
        {/* ---------------------------------------------------- brand panel */}
        {/* Signing in, this panel narrows into the admin sidebar (same name in admin-shell.tsx), and back on sign-out. */}
        <ViewTransition name="gb-panel" share="gb-morph" default="none">
          <aside className="relative hidden w-[46%] flex-col justify-between overflow-hidden bg-brand-950 p-12 text-white lg:flex xl:p-16">
            <TopoLines
              className="absolute inset-0 h-full w-full text-white/[0.05]"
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
              <p className="gb-rise text-sm font-semibold text-sun-300" style={step(1)}>
                LGU workspace
              </p>
              <h2 className="gb-rise mt-4 text-5xl font-semibold leading-[1.04] tracking-[-0.03em]" style={step(2)}>
                Plan services where people <span className="text-sun-300">are.</span>
              </h2>
              <p className="gb-rise mt-5 text-lg leading-relaxed text-white/70" style={step(3)}>
                Import facility data, measure how far each barangay is from the services it needs, and see where to build next.
              </p>
              {totals ? (
                <dl className="mt-10 grid grid-cols-2 gap-6 border-t border-white/10 pt-6 animate-fade-in">
                  <div>
                    <dt className="text-sm text-white/55">Facilities mapped</dt>
                    <dd className="tabular mt-1 font-display text-3xl font-semibold">
                      <CountUp value={totals.facilities} />
                    </dd>
                  </div>
                  <div>
                    <dt className="text-sm text-white/55">Barangays</dt>
                    <dd className="tabular mt-1 font-display text-3xl font-semibold">
                      <CountUp value={totals.barangays} />
                    </dd>
                  </div>
                </dl>
              ) : null}
            </div>

            <p className="relative text-xs text-white/45">GeoBayan · Spatial decision support for Philippine LGUs</p>
          </aside>
        </ViewTransition>

        {/* ----------------------------------------------------------- form */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* The way back sits at the top, level with the logo and where the public header has "Sign in", so it is
              seen at once (it used to be under the form, below the fold on short screens). */}
          <header
            className="gb-rise flex items-center justify-between gap-3 px-5 pt-3 sm:px-8 lg:px-12 lg:pt-11 xl:px-16 xl:pt-15"
            style={step(0)}
          >
            <Link href="/" className="flex w-fit lg:hidden">
              <Logo />
            </Link>
            <ButtonLink href="/" variant="secondary" icon={<ArrowLeft className="size-4" aria-hidden />} className="ml-auto">
              {/* As much of the label as fits beside the logo: "Back" (under 360px), "Back to portal", then in full. */}
              <span>
                Back<span className="max-[360px]:hidden"> to<span className="max-sm:hidden"> the public</span> portal</span>
              </span>
            </ButtonLink>
          </header>

          <main className="flex flex-1 items-center justify-center px-5 py-10 sm:px-8">
            <div className="w-full max-w-[400px]">
              <h1 className="gb-rise text-[32px] font-semibold leading-tight text-ink" style={step(1)}>
                Sign in
              </h1>
              <p className="gb-rise mt-1.5 text-stone-600" style={step(2)}>
                Use the account your LGU administrator created for you.
              </p>

              {/* A wrong password shakes the form once (globals.css .gb-shake). */}
              <form
                onSubmit={submit}
                onAnimationEnd={(e) => {
                  if (e.target === e.currentTarget) setShake(false);
                }}
                className={clsx('mt-8 space-y-5', shake && 'gb-shake')}
              >
                {error ? (
                  <Alert tone="danger" className="animate-fade-in">
                    {error}
                  </Alert>
                ) : null}
                <div className="gb-rise space-y-1.5" style={step(3)}>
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
                    onChange={(e) => {
                      setEmail(e.target.value);
                      setError(null);
                    }}
                    className={inputClass}
                  />
                </div>
                <div className="gb-rise space-y-1.5" style={step(4)}>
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
                      onChange={(e) => {
                        setPassword(e.target.value);
                        setError(null);
                      }}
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

                <div className="gb-rise" style={step(5)}>
                  <button
                    type="submit"
                    disabled={phase !== 'idle'}
                    className={clsx(
                      'flex h-12 w-full items-center justify-center gap-2 rounded-xl text-[15px] font-semibold text-white transition-[background-color,transform] duration-300 active:scale-[0.99]',
                      phase === 'done' ? 'cursor-default bg-leaf-600' : 'bg-brand-700 hover:bg-brand-800',
                      phase === 'busy' && 'cursor-progress',
                    )}
                  >
                    {phase === 'busy' ? (
                      <>
                        <LoaderCircle className="size-5 animate-spin" aria-hidden />
                        Signing in…
                      </>
                    ) : phase === 'done' ? (
                      <>
                        <SuccessMark />
                        <span className="gb-pop">{firstName ? `Welcome back, ${firstName}` : 'Welcome back'}</span>
                      </>
                    ) : (
                      'Sign in'
                    )}
                  </button>
                </div>
                <p role="status" className="sr-only">
                  {phase === 'done' ? 'Signed in. Opening the admin portal.' : ''}
                </p>
              </form>

              <p className="gb-rise mt-6 text-sm text-stone-500" style={step(6)}>
                No account yet? Ask your LGU&apos;s GeoBayan administrator.
              </p>
            </div>
          </main>
        </div>
      </div>
    </ViewTransition>
  );
}
