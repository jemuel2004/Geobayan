'use client';

import clsx from 'clsx';
import { ArrowLeft, Eye, EyeOff, LoaderCircle, Smartphone } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState, ViewTransition, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import { TopoLines } from '@/components/decor/topo-lines';
import { Logo } from '@/components/layout/logo';
import { CountUp } from '@/components/motion/count-up';
import { PAGE_ENTER, PAGE_EXIT, SIGN_IN } from '@/components/motion/page-transition';
import { ButtonLink } from '@/components/ui/button';
import { Alert } from '@/components/ui/feedback';
import { ApiError, errorMessage, useApi } from '@/lib/api';
import { useAuth, type CodeChallenge } from '@/lib/auth';
import type { Overview, User } from '@/lib/types';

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

/** The sign-in button: a spinner while checking, then the welcome. */
function SubmitButton({ phase, firstName, label, busyLabel }: { phase: Phase; firstName: string; label: ReactNode; busyLabel: string }) {
  return (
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
          {busyLabel}
        </>
      ) : phase === 'done' ? (
        <>
          <SuccessMark />
          <span className="gb-pop">{firstName ? `Welcome back, ${firstName}` : 'Welcome back'}</span>
        </>
      ) : (
        label
      )}
    </button>
  );
}

export function LoginView() {
  const { login, verifyCode, status } = useAuth();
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
  // Two-step sign-in: after the right password, the code from the authenticator app (or a recovery code).
  const [challenge, setChallenge] = useState<CodeChallenge | null>(null);
  const [code, setCode] = useState('');
  const [recovery, setRecovery] = useState(false);
  const codeInput = useRef<HTMLInputElement>(null);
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

  useEffect(() => {
    if (challenge) codeInput.current?.focus();
  }, [challenge, recovery]);

  const welcome = async (user: User) => {
    setFirstName(user.fullName.trim().split(/\s+/)[0] ?? '');
    setPhase('done');
    // A moment to read the welcome, then the panel opens into the portal (see admin-shell.tsx).
    await new Promise((resolve) => setTimeout(resolve, WELCOME_MS));
    router.replace(next, { transitionTypes: [SIGN_IN] });
  };

  const fail = (err: unknown) => {
    setError(errorMessage(err));
    setShake(true);
    setPhase('idle');
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (phase !== 'idle') return;
    setError(null);
    setPhase('busy');
    try {
      const result = await login(email, password);
      if (result.code) {
        setChallenge(result.code);
        setCode('');
        setRecovery(false);
        setPhase('idle');
        return;
      }
      await welcome(result.user);
    } catch (err) {
      fail(err);
    }
  };

  const sendCode = async (value: string) => {
    if (!challenge || phase !== 'idle') return;
    setError(null);
    setPhase('busy');
    try {
      await welcome(await verifyCode(challenge.challenge, value));
    } catch (err) {
      // Too slow (or the account changed meanwhile): back to the password.
      if (err instanceof ApiError && (err.details as { reason?: string } | undefined)?.reason === 'challenge_expired') startOver();
      setCode('');
      fail(err);
    }
  };

  const submitCode = (e: FormEvent) => {
    e.preventDefault();
    void sendCode(code);
  };

  const startOver = () => {
    setChallenge(null);
    setCode('');
    setPassword('');
    setError(null);
  };

  const codeReady = recovery ? code.replace(/[^a-z0-9]/gi, '').length === 8 : /^\d{6}$/.test(code.replace(/\s/g, ''));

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
              {challenge ? (
                <div key="code" className="animate-fade-in">
                  <p className="flex items-center gap-2 text-sm font-semibold text-brand-700">
                    <Smartphone className="size-4" aria-hidden />
                    Two-step sign-in
                  </p>
                  <h1 className="mt-1 text-[32px] font-semibold leading-tight text-ink">{recovery ? 'Enter a recovery code' : 'Enter your code'}</h1>
                  <p className="mt-1.5 text-stone-600">
                    {recovery
                      ? 'Use one of the recovery codes you saved when you turned on two-step sign-in. Each code works once.'
                      : 'Open your authenticator app and enter the 6-digit code shown for GeoBayan.'}
                  </p>

                  <form
                    onSubmit={submitCode}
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
                    <div className="space-y-1.5">
                      <label htmlFor="code" className="block text-sm font-semibold text-stone-700">
                        {recovery ? 'Recovery code' : 'Code from your app'}
                      </label>
                      {recovery ? (
                        <input
                          ref={codeInput}
                          key="recovery"
                          id="code"
                          type="text"
                          autoComplete="off"
                          autoCapitalize="characters"
                          spellCheck={false}
                          required
                          placeholder="XXXX-XXXX"
                          maxLength={12}
                          value={code}
                          onChange={(e) => {
                            setCode(e.target.value.toUpperCase());
                            setError(null);
                          }}
                          className={`${inputClass} font-mono tracking-[0.2em]`}
                        />
                      ) : (
                        <input
                          ref={codeInput}
                          key="app"
                          id="code"
                          type="text"
                          inputMode="numeric"
                          autoComplete="one-time-code"
                          pattern="[0-9 ]*"
                          required
                          placeholder="123456"
                          maxLength={7}
                          value={code}
                          onChange={(e) => {
                            const value = e.target.value.replace(/[^0-9 ]/g, '');
                            setCode(value);
                            setError(null);
                            // Sent as soon as all six digits are in (also when pasted or filled in by the phone).
                            if (/^\d{6}$/.test(value.replace(/\s/g, ''))) void sendCode(value);
                          }}
                          className={`${inputClass} tabular text-center text-2xl font-semibold tracking-[0.35em] placeholder:text-stone-300`}
                        />
                      )}
                    </div>

                    <SubmitButton phase={phase} firstName={firstName} label="Verify" busyLabel="Checking…" />
                    <p role="status" className="sr-only">
                      {phase === 'done' ? 'Signed in. Opening the admin portal.' : ''}
                    </p>
                  </form>

                  <div className="mt-6 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm">
                    <button
                      type="button"
                      disabled={phase !== 'idle'}
                      onClick={() => {
                        setRecovery((r) => !r);
                        setCode('');
                        setError(null);
                      }}
                      className="font-semibold text-brand-700 hover:underline disabled:opacity-50"
                    >
                      {recovery ? 'Use the code from my app' : 'Lost your phone? Use a recovery code'}
                    </button>
                    <button type="button" disabled={phase !== 'idle'} onClick={startOver} className="font-semibold text-stone-500 hover:text-ink disabled:opacity-50">
                      Start over
                    </button>
                  </div>
                </div>
              ) : (
                <>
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
                      <SubmitButton phase={phase} firstName={firstName} label="Sign in" busyLabel="Signing in…" />
                    </div>
                    <p role="status" className="sr-only">
                      {phase === 'done' ? 'Signed in. Opening the admin portal.' : ''}
                    </p>
                  </form>
                </>
              )}

              {challenge ? (
                <p className="mt-6 text-sm text-stone-500">No access to your app or recovery codes? Ask your administrator to reset two-step sign-in.</p>
              ) : (
                <p className="gb-rise mt-6 text-sm text-stone-500" style={step(6)}>
                  No account yet? Ask your LGU&apos;s GeoBayan administrator.
                </p>
              )}
            </div>
          </main>
        </div>
      </div>
    </ViewTransition>
  );
}
