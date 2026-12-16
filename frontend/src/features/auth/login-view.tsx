'use client';

import clsx from 'clsx';
import { ArrowLeft, Eye, EyeOff, LoaderCircle, Smartphone } from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, ViewTransition, type FormEvent, type ReactNode } from 'react';
import { Logo } from '@/components/layout/logo';
import { PAGE_ENTER, PAGE_EXIT, SIGN_IN } from '@/components/motion/page-transition';
import type { Frame, Pose } from '@/components/relief/scene';
import { ButtonLink } from '@/components/ui/button';
import { Alert } from '@/components/ui/feedback';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import { ApiError, errorMessage, useApi } from '@/lib/api';
import { useAuth, type CodeChallenge } from '@/lib/auth';
import { useMediaQuery } from '@/lib/hooks';
import type { Overview, User } from '@/lib/types';

const ReliefMap = dynamic(() => import('@/components/relief/relief-map'), { ssr: false });

/** The whole country, with open sea where the headline is; in the strip on phones Luzon alone, close up. */
const frame = (w: number, h: number): Frame =>
  h > 400 ? { x: w * 0.07, y: h * 0.13, width: w * 0.89, height: h * 0.81 } : { x: w * 0.06, y: h * 0.27, width: w * 1.04, height: Math.min(w * 1.42, 640) };
const FROM_THE_EAST: Pose = { azimuth: 27, pitch: 49 };

/** Only allow redirects back into the admin portal (no open redirects). */
function safeNext(value: string | null): string {
  return value && value.startsWith('/admin') && !value.startsWith('//') ? value : '/admin';
}
/** Where to after signing in: the page that was asked for (?next=). Read only when needed, so the form is plain HTML. */
const nextPath = () => safeNext(new URLSearchParams(window.location.search).get('next'));

const inputClass =
  'h-12 w-full rounded-xl border border-stone-300 bg-surface px-4 text-[15px] text-ink transition placeholder:text-stone-400 hover:border-stone-400 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100';

/** How long the welcome shows before the panel opens into the portal. */
const WELCOME_MS = 700;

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
  const isWide = useMediaQuery('(min-width: 1024px)');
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
  const { data: summary } = useApi<{ data: Overview }>('/public/summary');
  const { population, censusYear } = summary?.data.totals ?? {};

  // Opened with a session already running: straight into the portal, with the same hand-over as signing in.
  useEffect(() => {
    if (status === 'authenticated' && phase === 'idle') router.replace(nextPath(), { transitionTypes: [SIGN_IN] });
  }, [status, phase, router]);

  // Fetch the portal page while the person types, so it is ready the moment the password is accepted.
  useEffect(() => {
    router.prefetch(nextPath());
  }, [router]);

  useEffect(() => {
    if (challenge) codeInput.current?.focus();
  }, [challenge, recovery]);

  const welcome = async (user: User) => {
    setFirstName(user.fullName.trim().split(/\s+/)[0] ?? '');
    setPhase('done');
    // A moment to read the welcome, then the panel opens into the portal (see admin-shell.tsx).
    await new Promise((resolve) => setTimeout(resolve, WELCOME_MS));
    router.replace(nextPath(), { transitionTypes: [SIGN_IN] });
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
      <div className="relative flex min-h-dvh flex-col bg-plane lg:flex-row">
        {/* ---------------------------------------------------- where people live */}
        {/* Always night, so it can narrow into the admin sidebar when someone signs in (same name in admin-shell.tsx),
            and open again on sign-out. On phones it is a strip above the form. */}
        <ViewTransition name="gb-panel" share="gb-morph" default="none">
          <aside
            data-sea=""
            className="relative h-[clamp(160px,27svh,250px)] shrink-0 overflow-hidden text-white [--color-sea:var(--color-brand-950)] lg:h-auto lg:min-h-[560px] lg:w-[48%]"
          >
            <ReliefMap night metric="residents" unit="residents" frame={frame} pose={FROM_THE_EAST} labels={isWide ? 3 : 1} showKey={false} className="inset-0" />
            <div className="pointer-events-none relative px-5 pt-3 sm:px-8 lg:p-10 xl:p-12">
              <Link href="/" className="pointer-events-auto flex h-10 w-fit items-center">
                <Logo light />
              </Link>
              <h2 className="text-[21px] font-semibold leading-[1.08] tracking-[-0.025em] max-lg:absolute max-lg:top-[calc(clamp(160px,27svh,250px)-4.25rem)] lg:mt-9 lg:text-[clamp(30px,2.85vw,50px)]">
                Plan services
                <br />
                where people are.
              </h2>
              <p className="mt-4 hidden max-w-60 leading-relaxed text-white/70 lg:block">
                {population ? `Where ${Math.round(population / 1_000_000)} million people live, by the ${censusYear} census. ` : ''}
                <span className="whitespace-nowrap">The taller, the more.</span>
              </p>
            </div>
          </aside>
        </ViewTransition>

        {/* ----------------------------------------------------------- form */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* The way back sits at the top, level with the logo, where the public header has "Sign in". */}
          <header className="flex items-center justify-end gap-2 px-5 pt-3 max-lg:absolute max-lg:right-0 max-lg:top-0 sm:px-8 lg:px-10 lg:pt-10 xl:px-12 xl:pt-12">
            <ThemeToggle className="max-lg:text-white/80 max-lg:hover:bg-white/10 max-lg:hover:text-white" />
            <ButtonLink href="/" variant="secondary" icon={<ArrowLeft className="size-4" aria-hidden />}>
              {/* As much of the label as fits beside the logo: "Back" (small phones), "Back to portal", then in full. */}
              <span>
                Back<span className="max-[385px]:hidden"> to<span className="max-sm:hidden"> the public</span> portal</span>
              </span>
            </ButtonLink>
          </header>

          <main className="flex flex-1 items-center justify-center px-5 py-8 sm:px-8 lg:py-10">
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
                  <h1 className="text-[32px] font-semibold leading-tight text-ink">Sign in</h1>
                  <p className="mt-1.5 text-balance text-stone-600">Use the account your LGU administrator created for you.</p>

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
                        onChange={(e) => {
                          setEmail(e.target.value);
                          setError(null);
                        }}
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

                    <SubmitButton phase={phase} firstName={firstName} label="Sign in" busyLabel="Signing in…" />
                    <p role="status" className="sr-only">
                      {phase === 'done' ? 'Signed in. Opening the admin portal.' : ''}
                    </p>
                  </form>
                </>
              )}

              {challenge ? (
                <p className="mt-6 text-sm text-stone-500">No access to your app or recovery codes? Ask your administrator to reset two-step sign-in.</p>
              ) : (
                <p className="mt-6 text-sm text-stone-500">No account yet? Ask your LGU’s GeoBayan administrator.</p>
              )}
            </div>
          </main>
        </div>
      </div>
    </ViewTransition>
  );
}
