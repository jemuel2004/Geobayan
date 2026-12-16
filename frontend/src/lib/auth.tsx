'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ACCOUNT_ACTION_EVENT, api, forgetSession, hasSession, insist, UNAUTHORIZED_EVENT } from './api';
import type { Role, User } from './types';

const RANK: Record<Role, number> = { viewer: 1, planner: 2, admin: 3 };

/** Before the sign-in cookie, the token was kept in the browser's storage, where page scripts could read it. */
const LEGACY_TOKEN_KEY = 'geobayan.token';

/** Set from signing out until the API has confirmed it. */
const SIGNING_OUT_KEY = 'geobayan.signing-out';

/** A value in the browser's storage, which may be unavailable. */
function stored(action: (storage: Storage) => string | null | void): string | null {
  try {
    return action(window.localStorage) ?? null;
  } catch {
    return null;
  }
}

const signedOutForGood = () => void stored((s) => s.removeItem(SIGNING_OUT_KEY));

let signingOut: Promise<void> | null = null;

/** Only the API can remove the session cookie; until it has, finishSigningOut() asks again. */
function endSession(): void {
  stored((s) => s.setItem(SIGNING_OUT_KEY, '1'));
  // keepalive: the request outlives the page change that follows.
  signingOut = insist('/auth/logout', { method: 'POST', keepalive: true }).then(signedOutForGood, () => undefined);
}

/** For a sign-out that did not reach the API: with the next page, and when the connection is back. */
function finishSigningOut(): void {
  if (stored((s) => s.getItem(SIGNING_OUT_KEY))) endSession();
}

/** True when this user has at least this role. */
export function hasRole(user: User | null, role: Role): boolean {
  return user ? RANK[user.role] >= RANK[role] : false;
}

/** The password was right; the account also asks for a code from its authenticator app (verifyCode). */
export interface CodeChallenge {
  challenge: string;
  expiresIn: number;
}

export type LoginResult = { user: User; code?: never } | { user?: never; code: CodeChallenge };

interface AuthState {
  user: User | null;
  status: 'loading' | 'authenticated' | 'anonymous';
  /** Checks the password: signs in and returns the user, or returns the challenge when a code is needed next. */
  login: (email: string, password: string) => Promise<LoginResult>;
  /** Second step of a two-step sign-in: the code from the app (or a recovery code). */
  verifyCode: (challenge: string, code: string) => Promise<User>;
  logout: () => void;
  /** Replaces the signed-in user after a profile change (name, picture). */
  updateUser: (user: User) => void;
  /** True when the signed-in user has at least this role. */
  can: (role: Role) => boolean;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [status, setStatus] = useState<AuthState['status']>('loading');

  useEffect(() => {
    stored((s) => s.removeItem(LEGACY_TOKEN_KEY));
    if (!hasSession()) {
      finishSigningOut();
      setStatus('anonymous');
      return;
    }
    // A refused sign-in also clears the readable cookie (api() does that on 401); when the API is only unreachable it
    // stays, so the next visit checks again.
    insist<{ user: User }>('/auth/me')
      .then((r) => {
        setUser(r.user);
        setStatus('authenticated');
      })
      .catch(() => setStatus('anonymous'));
  }, []);

  // The API asked for something first (a new password, two-step sign-in): reload the account, whose flags say what.
  useEffect(() => {
    const onAction = () => {
      api<{ user: User }>('/auth/me')
        .then((r) => setUser(r.user))
        .catch(() => undefined);
    };
    window.addEventListener(ACCOUNT_ACTION_EVENT, onAction);
    return () => window.removeEventListener(ACCOUNT_ACTION_EVENT, onAction);
  }, []);

  useEffect(() => {
    const onUnauthorized = () => {
      setUser(null);
      setStatus('anonymous');
    };
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    window.addEventListener('online', finishSigningOut);
    return () => {
      window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
      window.removeEventListener('online', finishSigningOut);
    };
  }, []);

  // The API has set the sign-in cookies with its answer, in place of any before.
  const signedIn = useCallback((r: { user: User }) => {
    signedOutForGood();
    setUser(r.user);
    setStatus('authenticated');
    return r.user;
  }, []);

  const login = useCallback(
    async (email: string, password: string): Promise<LoginResult> => {
      // The answer about the sign-in before must not come after this one and end it.
      await signingOut;
      const r = await api<{ user: User } | { twoFactor: CodeChallenge }>('/auth/login', { method: 'POST', body: { email, password } });
      if ('twoFactor' in r) return { code: r.twoFactor };
      return { user: signedIn(r) };
    },
    [signedIn],
  );

  const verifyCode = useCallback(
    async (challenge: string, code: string) => signedIn(await api<{ user: User }>('/auth/login/code', { method: 'POST', body: { challenge, code } })),
    [signedIn],
  );

  // The page forgets the sign-in at once.
  const logout = useCallback(() => {
    forgetSession();
    endSession();
    setUser(null);
    setStatus('anonymous');
  }, []);

  const updateUser = useCallback((next: User) => setUser(next), []);

  const value = useMemo<AuthState>(
    () => ({ user, status, login, verifyCode, logout, updateUser, can: (role) => hasRole(user, role) }),
    [user, status, login, verifyCode, logout, updateUser],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/**
 * While `user` is set, the components inside keep seeing that user as signed in, whatever the session now says. The
 * admin portal wraps its pages in this while signing out, so they do not redraw as "signed out" (missing buttons,
 * "admins only" notes) in the frames the sign-out animation shows; the portal unmounts a moment later. The session
 * itself (cookie, API access) is already gone. Always renders the provider, so the pages never remount.
 */
export function AuthSnapshot({ user, children }: { user: User | null; children: ReactNode }) {
  const live = useAuth();
  const value = useMemo<AuthState>(
    () => (user ? { ...live, user, status: 'authenticated', can: (role) => hasRole(user, role) } : live),
    [live, user],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
