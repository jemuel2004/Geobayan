'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, getToken, setToken, UNAUTHORIZED_EVENT } from './api';
import type { Role, User } from './types';

const RANK: Record<Role, number> = { viewer: 1, planner: 2, admin: 3 };

/** True when this user has at least this role. */
export function hasRole(user: User | null, role: Role): boolean {
  return user ? RANK[user.role] >= RANK[role] : false;
}

interface AuthState {
  user: User | null;
  status: 'loading' | 'authenticated' | 'anonymous';
  /** Signs in and returns the signed-in user. */
  login: (email: string, password: string) => Promise<User>;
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
    if (!getToken()) {
      setStatus('anonymous');
      return;
    }
    api<{ user: User }>('/auth/me')
      .then((r) => {
        setUser(r.user);
        setStatus('authenticated');
      })
      .catch(() => {
        setToken(null);
        setStatus('anonymous');
      });
  }, []);

  useEffect(() => {
    const onUnauthorized = () => {
      setUser(null);
      setStatus('anonymous');
    };
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const r = await api<{ token: string; user: User }>('/auth/login', { method: 'POST', body: { email, password } });
    setToken(r.token);
    setUser(r.user);
    setStatus('authenticated');
    return r.user;
  }, []);

  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
    setStatus('anonymous');
  }, []);

  const updateUser = useCallback((next: User) => setUser(next), []);

  const value = useMemo<AuthState>(
    () => ({ user, status, login, logout, updateUser, can: (role) => hasRole(user, role) }),
    [user, status, login, logout, updateUser],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/**
 * While `user` is set, the components inside keep seeing that user as signed in, whatever the session now says. The
 * admin portal wraps its pages in this while signing out, so they do not redraw as "signed out" (missing buttons,
 * "admins only" notes) in the frames the sign-out animation shows; the portal unmounts a moment later. The session
 * itself (token, API access) is already gone. Always renders the provider, so the pages never remount.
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
