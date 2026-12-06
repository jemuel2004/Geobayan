'use client';

import { usePathname } from 'next/navigation';
import { ViewTransition, type ReactNode } from 'react';

/** Transition types set on the navigations that sign a person in or out (router.replace(..., { transitionTypes })). */
export const SIGN_IN = 'sign-in';
export const SIGN_OUT = 'sign-out';

/** View transition classes (globals.css) by transition type: signing in has its own, slower hand-over. */
export const PAGE_ENTER = { [SIGN_IN]: 'gb-signin-enter', default: 'gb-page-enter' };
export const PAGE_EXIT = { [SIGN_IN]: 'gb-signin-exit', default: 'gb-page-exit' };

/**
 * A whole layout (public portal, admin portal) entering or leaving as one, when a navigation crosses from one to the
 * other or to the sign-in page. React only animates the outermost <ViewTransition> of content that enters or leaves,
 * and only when no DOM element sits above it, so this must wrap the layout's root element.
 */
export function LayoutTransition({ children }: { children: ReactNode }) {
  return (
    <ViewTransition enter={PAGE_ENTER} exit={PAGE_EXIT} default="none">
      {children}
    </ViewTransition>
  );
}

/**
 * Animates page changes inside a layout with the browser's View Transitions: the old page fades out quickly and the
 * new one rises into place. Rendered by the route templates (app/(public)/template.tsx, app/admin/template.tsx), so
 * nothing in the DOM sits above it. Keyed by `id` (default: the page address), so each navigation is an exit and an
 * enter, while filter changes in the query string never animate. Browsers without view transitions swap the page
 * instantly, and the motion is removed for people who ask for reduced motion (globals.css).
 */
export function PageTransition({ id, className, children }: { id?: string; className?: string; children: ReactNode }) {
  const pathname = usePathname();
  return (
    <ViewTransition key={id ?? pathname} enter={PAGE_ENTER} exit={PAGE_EXIT} default="none">
      <div className={className}>{children}</div>
    </ViewTransition>
  );
}
