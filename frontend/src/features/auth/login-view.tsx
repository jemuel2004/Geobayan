'use client';

import { ArrowLeft, ArrowRight, Eye, EyeOff, LoaderCircle, Lock, Mail, MapPinned, Radar, Target } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { TopoLines } from '@/components/decor/topo-lines';
import { Logo } from '@/components/layout/logo';
import { Reveal } from '@/components/motion/reveal';
import { Alert } from '@/components/ui/feedback';
import { IconTile, type Accent } from '@/components/ui/icon-tile';
import { errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';

/** Only allow redirects back into the admin portal (no open redirects). */
function safeNext(value: string | null): string {
  return value && value.startsWith('/admin') && !value.startsWith('//') ? value : '/admin';
}

const FEATURES: { icon: ReactNode; accent: Accent; title: string; text: string }[] = [
  { icon: <MapPinned />, accent: 'coral', title: 'Map every facility', text: 'Import, clean and publish datasets.' },
  { icon: <Radar />, accent: 'leaf', title: 'Measure access', text: 'Distance and coverage per barangay.' },
  { icon: <Target />, accent: 'sun', title: 'Find the gaps', text: 'Rank areas that need services most.' },
];

const inputClass =
  'h-12 w-full rounded-2xl border border-stone-200 bg-white pl-11 pr-4 text-[15px] text-ink shadow-xs transition placeholder:text-stone-400 hover:border-stone-300 focus:border-brand-400 focus:outline-none focus:ring-4 focus:ring-brand-100';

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
      <aside className="relative hidden w-[52%] flex-col justify-between overflow-hidden bg-brand-950 p-12 text-white lg:flex xl:p-16">
        <div aria-hidden className="absolute -left-32 -top-32 size-[480px] rounded-full bg-brand-500/30 blur-3xl" />
        <div aria-hidden className="absolute -bottom-40 -right-20 size-[420px] rounded-full bg-ube-500/25 blur-3xl" />
        <TopoLines
          className="absolute inset-0 h-full w-full text-white/[0.08]"
          centers={[
            { x: 900, y: 180, seed: 2.1 },
            { x: 200, y: 760, seed: 5.3 },
          ]}
          rings={10}
        />

        <Link href="/" className="relative w-fit">
          <Logo light />
        </Link>

        <div className="relative max-w-md">
          <Reveal>
            <p className="text-xs font-bold uppercase tracking-[0.24em] text-sun-300">LGU workspace</p>
          </Reveal>
          <Reveal delay={80}>
            <h2 className="mt-4 text-5xl font-semibold leading-[1.02]">
              Plan services <span className="text-gradient">where people are.</span>
            </h2>
          </Reveal>
          <ul className="mt-10 space-y-3">
            {FEATURES.map((f, i) => (
              <Reveal as="li" key={f.title} variant="left" delay={200 + i * 110}>
                <div className="flex items-center gap-4 rounded-2xl bg-white/[0.06] p-3.5 ring-1 ring-inset ring-white/10 backdrop-blur-sm">
                  <IconTile icon={f.icon} accent={f.accent} solid />
                  <div>
                    <p className="font-semibold">{f.title}</p>
                    <p className="text-sm text-white/55">{f.text}</p>
                  </div>
                </div>
              </Reveal>
            ))}
          </ul>
        </div>

        <p className="relative text-xs text-white/40">GeoBayan · Spatial decision support for Philippine LGUs</p>
      </aside>

      {/* ------------------------------------------------------------- form */}
      <main className="relative flex flex-1 items-center justify-center px-5 py-12">
        <div aria-hidden className="absolute inset-0 bg-dots opacity-50 [mask-image:radial-gradient(ellipse_at_center,black,transparent_70%)]" />
        <div className="relative w-full max-w-[400px]">
          <Link href="/" className="mb-10 flex justify-center lg:hidden">
            <Logo />
          </Link>

          <Reveal>
            <h1 className="text-[32px] font-semibold leading-tight text-ink">Welcome back</h1>
            <p className="mt-1.5 text-stone-500">Sign in to the admin portal.</p>
          </Reveal>

          <Reveal delay={100}>
            <form onSubmit={submit} className="mt-8 space-y-4">
              {error ? <Alert tone="danger">{error}</Alert> : null}
              <div className="space-y-1.5">
                <label htmlFor="email" className="block text-[13px] font-semibold text-stone-700">
                  Email
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-4 top-1/2 size-[18px] -translate-y-1/2 text-stone-400" aria-hidden />
                  <input
                    id="email"
                    type="email"
                    autoComplete="username"
                    required
                    placeholder="you@lgu.gov.ph"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className={inputClass}
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="password" className="block text-[13px] font-semibold text-stone-700">
                  Password
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-4 top-1/2 size-[18px] -translate-y-1/2 text-stone-400" aria-hidden />
                  <input
                    id="password"
                    type={show ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className={`${inputClass} pr-12`}
                  />
                  <button
                    type="button"
                    onClick={() => setShow((s) => !s)}
                    className="absolute right-2 top-1/2 flex size-9 -translate-y-1/2 items-center justify-center rounded-xl text-stone-400 transition hover:bg-sand-100 hover:text-stone-700"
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
                className="group mt-2 flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-brand-500 to-brand-700 text-[15px] font-semibold text-white shadow-lg shadow-brand-700/25 transition hover:shadow-xl hover:shadow-brand-700/30 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {busy ? <LoaderCircle className="size-5 animate-spin" aria-hidden /> : null}
                Sign in
                {!busy ? <ArrowRight className="size-[18px] transition group-hover:translate-x-0.5" aria-hidden /> : null}
              </button>
            </form>
          </Reveal>

          <Reveal delay={180}>
            <p className="mt-6 text-center text-sm text-stone-500">Accounts are created by your administrator.</p>
            <div className="mt-10 flex justify-center">
              <Link href="/" className="inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold text-brand-700 transition hover:bg-brand-50">
                <ArrowLeft className="size-4" aria-hidden /> Back to the public portal
              </Link>
            </div>
          </Reveal>
        </div>
      </main>
    </div>
  );
}
