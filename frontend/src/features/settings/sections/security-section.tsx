'use client';

import clsx from 'clsx';
import { Activity, CircleCheck, Clock, KeyRound, LogOut, ShieldCheck, Unlock } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Alert, LoadingBlock } from '@/components/ui/feedback';
import { Field, Select } from '@/components/ui/field';
import { useToast } from '@/components/ui/toast';
import { api, errorMessage, useApi } from '@/lib/api';
import { formatDate, formatNumber } from '@/lib/format';
import type { SecurityOverview } from '@/lib/types';
import { SaveBar, useSettingsForm } from '../settings-form';

/**
 * Settings > Security: four sections, each with its state on its tab, so what needs doing shows at a glance. The open
 * section is in the address (#protection, #passwords, #sessions, #activity): links can open one and a reload keeps it.
 */

const DEFAULTS = {
  'security.max_login_attempts': 5,
  'security.password_min_length': 10,
  'security.session_hours': 8,
};

const TABS = ['protection', 'passwords', 'sessions', 'activity'] as const;
type Tab = (typeof TABS)[number];
const TAB_EVENT = 'geobayan:security-tab';

function subscribe(onChange: () => void) {
  for (const type of ['hashchange', 'popstate', TAB_EVENT]) window.addEventListener(type, onChange);
  return () => {
    for (const type of ['hashchange', 'popstate', TAB_EVENT]) window.removeEventListener(type, onChange);
  };
}

function useTab(): [Tab, (tab: Tab) => void] {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash.slice(1), () => '');
  const tab = (TABS as readonly string[]).includes(hash) ? (hash as Tab) : 'protection';
  const select = useCallback((next: Tab) => {
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search}#${next}`);
    window.dispatchEvent(new Event(TAB_EVENT));
  }, []);
  return [tab, select];
}

const SESSION_CHOICES = [8, 12, 24, 72, 168, 336, 720];
const ATTEMPT_CHOICES = [3, 4, 5, 6, 8, 10, 15, 20];
const LENGTH_CHOICES = [8, 10, 12, 14, 16, 20];

function hoursLabel(h: number): string {
  if (h % 24 === 0) return `${h / 24} day${h === 24 ? '' : 's'}`;
  return `${h} hour${h === 1 ? '' : 's'}`;
}

/** Keeps a saved value that is not among the usual choices selectable. */
const withValue = (choices: number[], value: number) => (choices.includes(value) ? choices : [...choices, value].sort((a, b) => a - b));

type Tone = 'success' | 'warning' | 'neutral';
const DOT: Record<Tone, string> = { success: 'bg-leaf-500', warning: 'bg-sun-500', neutral: 'bg-stone-400' };

const EVENT: Record<string, { label: string; tone: 'success' | 'warning' | 'danger' | 'neutral' | 'brand' }> = {
  'auth.login': { label: 'Signed in', tone: 'success' },
  'auth.login_failed': { label: 'Wrong password', tone: 'warning' },
  'auth.login_blocked': { label: 'Sign-in blocked', tone: 'danger' },
  'auth.change_password': { label: 'Changed password', tone: 'brand' },
  'auth.sign_out_others': { label: 'Signed out other devices', tone: 'neutral' },
  'user.unblock': { label: 'Unblocked by an admin', tone: 'neutral' },
  'user.sign_out': { label: 'Signed out by an admin', tone: 'neutral' },
  'security.sign_out_all': { label: 'Everyone signed out', tone: 'danger' },
};

export function SecuritySection() {
  const form = useSettingsForm(DEFAULTS);
  const overview = useApi<{ data: SecurityOverview }>('/security/overview');
  const { notify } = useToast();
  const [tab, setTab] = useTab();
  const [confirmAll, setConfirmAll] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const list = useRef<HTMLDivElement>(null);

  if (form.loading || (overview.isLoading && !overview.data)) return <LoadingBlock />;
  if (form.error) return <Alert tone="danger">{form.error.message}</Alert>;
  if (overview.error) return <Alert tone="danger">{overview.error.message}</Alert>;
  const o = overview.data!.data;
  const { draft, set } = form;
  const maxTries = draft['security.max_login_attempts'];
  const minLength = draft['security.password_min_length'];
  const hours = draft['security.session_hours'];

  const save = async () => {
    await form.save();
    void overview.mutate();
  };

  const run = async (key: string, path: string, done: string) => {
    setBusy(key);
    try {
      await api(path, { method: 'POST' });
      notify(done);
      void overview.mutate();
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setBusy(null);
    }
  };

  const tiles: { id: Tab; icon: ReactNode; label: string; tone: Tone; status: string }[] = [
    {
      id: 'protection',
      icon: <ShieldCheck />,
      label: 'Sign-in protection',
      ...(o.blockedAccounts.length
        ? { tone: 'warning' as const, status: `${o.blockedAccounts.length} account${o.blockedAccounts.length === 1 ? '' : 's'} blocked now` }
        : { tone: 'success' as const, status: `Blocks after ${maxTries} wrong tries` }),
    },
    {
      id: 'passwords',
      icon: <KeyRound />,
      label: 'Passwords',
      ...(o.temporaryPasswords.length
        ? { tone: 'warning' as const, status: `${o.temporaryPasswords.length} still on a temporary password` }
        : { tone: 'success' as const, status: `At least ${minLength} characters` }),
    },
    { id: 'sessions', icon: <Clock />, label: 'Sessions', tone: 'neutral', status: `Signed in for ${hoursLabel(hours)}` },
    {
      id: 'activity',
      icon: <Activity />,
      label: 'Activity',
      ...(o.last24h.failed
        ? { tone: 'warning' as const, status: `${formatNumber(o.last24h.failed)} failed in the last 24 hours` }
        : { tone: 'success' as const, status: 'No failed sign-ins in 24 hours' }),
    },
  ];

  // Arrow keys move between the tabs (the tab pattern of WAI-ARIA).
  const onKeyDown = (e: KeyboardEvent) => {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = TABS[(TABS.indexOf(tab) + step + TABS.length) % TABS.length]!;
    setTab(next);
    list.current?.querySelector<HTMLElement>(`[data-tab="${next}"]`)?.focus();
  };

  return (
    <div className="space-y-5">
      <div ref={list} role="tablist" aria-label="Security" onKeyDown={onKeyDown} className="grid grid-cols-2 gap-2.5 xl:grid-cols-4">
        {tiles.map((t) => {
          const on = t.id === tab;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={`security-tab-${t.id}`}
              data-tab={t.id}
              aria-selected={on}
              aria-controls={`security-panel-${t.id}`}
              tabIndex={on ? 0 : -1}
              onClick={() => setTab(t.id)}
              className={clsx(
                'flex min-w-0 flex-col items-start gap-2 rounded-2xl border bg-white p-3.5 text-left transition',
                on ? 'border-brand-500 ring-2 ring-brand-100' : 'border-stone-200 hover:border-stone-300',
              )}
            >
              <span className={clsx('flex items-center gap-2 text-sm font-semibold [&_svg]:size-4', on ? 'text-brand-800' : 'text-ink')}>
                {t.icon}
                {t.label}
              </span>
              <span className="flex items-start gap-1.5 text-xs leading-snug text-stone-500">
                <span aria-hidden className={clsx('mt-1 size-2 shrink-0 rounded-full', DOT[t.tone])} />
                <span className="min-w-0">{t.status}</span>
              </span>
            </button>
          );
        })}
      </div>

      <Panel id="protection" tab={tab}>
        <Card>
          <CardHeader title="Sign-in protection" subtitle="Wrong passwords are counted for each email address" actions={<Badge tone="success">Always on</Badge>} />
          <CardBody className="space-y-4">
            <Field label="Wrong passwords before a block" hint="In a row, for the same email address." htmlFor="sec-attempts" className="max-w-xs">
              <Select id="sec-attempts" value={maxTries} onChange={(e) => set('security.max_login_attempts', Number(e.target.value))}>
                {withValue(ATTEMPT_CHOICES, maxTries).map((n) => (
                  <option key={n} value={n}>
                    {n} tries
                  </option>
                ))}
              </Select>
            </Field>
            <Facts
              items={[
                `After ${maxTries} wrong passwords in a row, sign-in with that email is blocked for ${o.settings.blockMinutes.join(', then ')} minutes. Even the right password waits until the block ends.`,
                'Every address typed is counted the same way, with or without an account, so the sign-in page never reveals who has one.',
                'One connection (IP address) can try at most 20 sign-ins in 15 minutes, whatever the email.',
                'Unblocking an account below, or giving it a new password in Users, lifts its block at once.',
              ]}
            />
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Blocked right now" subtitle="Accounts that cannot sign in until their block ends" />
          <CardBody>
            {o.blockedAccounts.length ? (
              <ul className="divide-y divide-stone-100">
                {o.blockedAccounts.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-ink">{a.fullName}</p>
                      <p className="truncate text-xs text-stone-500">
                        {a.email} · until {formatDate(a.blockedUntil)}
                      </p>
                    </div>
                    <Button size="sm" variant="secondary" icon={<Unlock className="size-3.5" />} loading={busy === `unblock-${a.id}`} onClick={() => void run(`unblock-${a.id}`, `/users/${a.id}/unblock`, `${a.fullName} can sign in again`)}>
                      Unblock
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-stone-500">No account is blocked.</p>
            )}
            {o.blockedAddresses > o.blockedAccounts.length ? (
              <p className="mt-3 text-xs text-stone-500">
                {o.blockedAddresses - o.blockedAccounts.length} other blocked address{o.blockedAddresses - o.blockedAccounts.length === 1 ? ' has' : 'es have'} no account: someone typed a wrong or unknown email.
              </p>
            ) : null}
          </CardBody>
        </Card>
      </Panel>

      <Panel id="passwords" tab={tab}>
        <Card>
          <CardHeader title="Passwords" subtitle="What every new password must be" />
          <CardBody className="space-y-4">
            <Field label="Minimum length" hint="Applies to new passwords; letters and numbers are always required." htmlFor="sec-length" className="max-w-xs">
              <Select id="sec-length" value={minLength} onChange={(e) => set('security.password_min_length', Number(e.target.value))}>
                {withValue(LENGTH_CHOICES, minLength).map((n) => (
                  <option key={n} value={n}>
                    {n} characters
                  </option>
                ))}
              </Select>
            </Field>
            <Facts
              items={[
                'Passwords are stored only as bcrypt hashes, never as text.',
                'A password set by an administrator (a new account or a reset in Users) is temporary: it opens nothing until its owner chooses their own.',
                'Changing a password signs the account out on its other devices.',
                'A new password must differ from the current one.',
              ]}
            />
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Still on a temporary password" subtitle="They choose their own the next time they sign in" />
          <CardBody>
            {o.temporaryPasswords.length ? (
              <ul className="divide-y divide-stone-100">
                {o.temporaryPasswords.map((u) => (
                  <li key={u.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-ink">{u.fullName}</p>
                      <p className="truncate text-xs text-stone-500">{u.email}</p>
                    </div>
                    <span className="text-xs text-stone-500">{u.lastLoginAt ? `Last signed in ${formatDate(u.lastLoginAt)}` : 'Never signed in'}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-stone-500">Everyone has chosen their own password.</p>
            )}
          </CardBody>
        </Card>
      </Panel>

      <Panel id="sessions" tab={tab}>
        <Card>
          <CardHeader title="Sessions" subtitle="How long a sign-in lasts" />
          <CardBody className="space-y-4">
            <Field label="Stay signed in for" hint="Applies to the next sign-in; shorter is safer on shared computers." htmlFor="sec-session" className="max-w-xs">
              <Select id="sec-session" value={hours} onChange={(e) => set('security.session_hours', Number(e.target.value))}>
                {withValue(SESSION_CHOICES, hours).map((h) => (
                  <option key={h} value={h}>
                    {hoursLabel(h)}
                  </option>
                ))}
              </Select>
            </Field>
            <Facts
              items={[
                <>
                  Everyone can sign out their other devices in{' '}
                  <Link href="/admin/settings/password" className="font-semibold text-brand-700 hover:underline">
                    Settings &gt; Password
                  </Link>
                  .
                </>,
                <>
                  Administrators can sign one person out, or disable an account, in{' '}
                  <Link href="/admin/users" className="font-semibold text-brand-700 hover:underline">
                    Users
                  </Link>
                  . A disabled account is signed out at once.
                </>,
                'A password change or reset ends the account’s other sign-ins.',
              ]}
            />
          </CardBody>
        </Card>
        <Card className="border-coral-200">
          <CardHeader title="Sign out everyone else" subtitle="For emergencies, such as a password that may have leaked" />
          <CardBody className="flex flex-wrap items-center justify-between gap-3">
            <p className="max-w-xl text-sm text-stone-600">Every other account is signed out on all its devices and signs in again with its password. You stay signed in.</p>
            <Button variant="danger" icon={<LogOut className="size-4" />} onClick={() => setConfirmAll(true)}>
              Sign out everyone else
            </Button>
          </CardBody>
        </Card>
      </Panel>

      <Panel id="activity" tab={tab}>
        <div className="grid grid-cols-3 gap-2.5">
          <Figure label="Sign-ins" value={o.last24h.signins} />
          <Figure label="Wrong passwords" value={o.last24h.failed} warn={o.last24h.failed > 0} />
          <Figure label="Blocks" value={o.last24h.blocks} warn={o.last24h.blocks > 0} />
        </div>
        <Card>
          <CardHeader
            title="Recent sign-in activity"
            subtitle="Figures above: the last 24 hours"
            actions={
              <Link href="/admin/audit" className="text-sm font-semibold text-brand-700 hover:underline">
                Full audit log
              </Link>
            }
          />
          <CardBody>
            {o.recent.length ? (
              <ul className="divide-y divide-stone-100">
                {o.recent.map((e) => {
                  const meta = EVENT[e.action] ?? { label: e.action, tone: 'neutral' as const };
                  const who = e.subjectName ?? (e.details.account === 'unknown' ? 'An email without an account' : 'Unknown');
                  return (
                    <li key={e.id} className="grid gap-1 py-2.5 sm:grid-cols-[150px_minmax(0,1fr)_auto] sm:items-center sm:gap-3">
                      <span>
                        <Badge tone={meta.tone}>{meta.label}</Badge>
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium text-ink">{who}</span>
                        {e.subjectEmail && e.subjectEmail !== who ? <span className="block truncate text-xs text-stone-500">{e.subjectEmail}</span> : null}
                      </span>
                      <span className="text-xs text-stone-500 sm:text-right">
                        {formatDate(e.createdAt)}
                        {e.ip ? <span className="block">{e.ip}</span> : null}
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-sm text-stone-500">No sign-in activity yet.</p>
            )}
          </CardBody>
        </Card>
      </Panel>

      <SaveBar dirty={form.dirty} saving={form.saving} onSave={() => void save()} onReset={form.reset} />

      <ConfirmDialog
        open={confirmAll}
        onClose={() => setConfirmAll(false)}
        danger
        title="Sign out everyone else?"
        confirmLabel="Sign out everyone"
        message={<p>Every other account is signed out on all its devices right away. People who are working will have to sign in again.</p>}
        onConfirm={async () => {
          try {
            const r = await api<{ data: { accounts: number } }>('/security/sign-out-all', { method: 'POST' });
            notify(`${r.data.accounts} account${r.data.accounts === 1 ? '' : 's'} signed out`);
            void overview.mutate();
          } catch (err) {
            notify(errorMessage(err), 'error');
          }
        }}
      />
    </div>
  );
}

/** A tab's content; kept mounted so a half-changed field survives a look at another tab. */
function Panel({ id, tab, children }: { id: Tab; tab: Tab; children: ReactNode }) {
  return (
    <div role="tabpanel" id={`security-panel-${id}`} aria-labelledby={`security-tab-${id}`} hidden={id !== tab} className="space-y-5">
      {children}
    </div>
  );
}

/** What always works, whatever the settings say. */
function Facts({ items }: { items: ReactNode[] }) {
  return (
    <ul className="space-y-2 rounded-2xl bg-sand-50 p-3.5 ring-1 ring-inset ring-sand-200">
      {items.map((item, i) => (
        <li key={i} className="flex items-start gap-2 text-[13px] leading-relaxed text-stone-600">
          <CircleCheck className="mt-0.5 size-4 shrink-0 text-leaf-600" aria-hidden />
          <span className="min-w-0">{item}</span>
        </li>
      ))}
    </ul>
  );
}

function Figure({ label, value, warn }: { label: string; value: number; warn?: boolean }) {
  return (
    <div className="rounded-2xl border border-stone-200 bg-white px-4 py-3">
      <p className="text-xs text-stone-500">{label}</p>
      <p className={clsx('tabular mt-0.5 font-display text-2xl font-semibold', warn ? 'text-coral-700' : 'text-ink')}>{formatNumber(value)}</p>
    </div>
  );
}
