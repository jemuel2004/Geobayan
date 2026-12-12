'use client';

import useSWR, { type SWRConfiguration } from 'swr';
import { API_URL } from './config';

const TOKEN_KEY = 'geobayan.token';
export const UNAUTHORIZED_EVENT = 'geobayan:unauthorized';
/** The API asks the signed-in person to do something first (choose a password, set up two-step sign-in). */
export const ACCOUNT_ACTION_EVENT = 'geobayan:account-action';
const ACCOUNT_ACTIONS = new Set(['password_change_required', 'two_factor_setup_required']);

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export function getToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setToken(token: string | null): void {
  try {
    if (token) window.localStorage.setItem(TOKEN_KEY, token);
    else window.localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* storage unavailable (private mode): session lasts until reload */
  }
}

interface ApiOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  form?: FormData;
  signal?: AbortSignal;
}

const UNREACHABLE = 'Cannot reach the GeoBayan API. Check your connection or the configured API URL.';

function parseBody(text: string): unknown {
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return text;
  }
}

/** Error for a failed response; a rejected token signs the user out. */
function responseError(status: number, data: unknown, hadToken: boolean): ApiError {
  const payload = (data ?? {}) as { error?: string; details?: unknown };
  if (status === 401 && hadToken) {
    setToken(null);
    window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
  }
  // E.g. an administrator required two-step sign-in while this person was working: the portal reloads their account
  // and shows the screen that asks for it.
  const reason = (payload.details as { reason?: unknown } | undefined)?.reason;
  if (status === 403 && typeof reason === 'string' && ACCOUNT_ACTIONS.has(reason)) window.dispatchEvent(new Event(ACCOUNT_ACTION_EVENT));
  return new ApiError(status, payload.error ?? `Request failed (${status})`, payload.details);
}

/** Calls the GeoBayan REST API (adds the bearer token when signed in). */
export async function api<T = unknown>(path: string, opts: ApiOptions = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  let body: BodyInit | undefined;
  if (opts.form) body = opts.form;
  else if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(opts.body);
  }

  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, { method: opts.method ?? 'GET', headers, body, signal: opts.signal });
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
    throw new ApiError(0, UNREACHABLE);
  }
  if (res.status === 204) return undefined as T;

  const data = parseBody(await res.text());
  if (!res.ok) throw responseError(res.status, data, Boolean(token));
  return data as T;
}

/**
 * POSTs a multipart form and reports upload progress (0-1), which fetch cannot do.
 * Errors are the same as api().
 */
export function uploadForm<T = unknown>(path: string, form: FormData, onProgress?: (fraction: number) => void): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const token = getToken();
    xhr.open('POST', `${API_URL}${path}`);
    xhr.setRequestHeader('Accept', 'application/json');
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress?.(e.loaded / e.total);
    };
    xhr.onerror = () => reject(new ApiError(0, UNREACHABLE));
    xhr.onload = () => {
      const data = parseBody(xhr.responseText);
      if (xhr.status >= 200 && xhr.status < 300) resolve(data as T);
      else reject(responseError(xhr.status, data, Boolean(token)));
    };
    xhr.send(form);
  });
}

/** Downloads an authenticated file (e.g. a CSV export) and saves it with the server's filename. */
export async function downloadFile(path: string, fallbackName: string): Promise<void> {
  const token = getToken();
  const res = await fetch(`${API_URL}${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!res.ok) throw new ApiError(res.status, `Download failed (${res.status})`);
  const disposition = res.headers.get('Content-Disposition') ?? '';
  const name = /filename="([^"]+)"/.exec(disposition)?.[1] ?? fallbackName;
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** SWR hook; pass null to skip. Keeps the previous data while revalidating. */
export function useApi<T>(path: string | null, config?: SWRConfiguration<T, ApiError>) {
  return useSWR<T, ApiError>(path, (p: string) => api<T>(p), {
    revalidateOnFocus: false,
    keepPreviousData: true,
    shouldRetryOnError: false,
    ...config,
  });
}

/** Builds a query string, skipping empty values. */
export function qs(params: Record<string, string | number | boolean | null | undefined | string[]>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === null || v === undefined || v === '') continue;
    if (Array.isArray(v)) {
      if (v.length) sp.set(k, v.join(','));
    } else sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : '';
}

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    const details = Array.isArray(err.details)
      ? (err.details as { path?: string; message?: string }[])
          .map((d) => (d.path ? `${d.path}: ${d.message}` : d.message))
          .join('; ')
      : '';
    return details ? `${err.message} (${details})` : err.message;
  }
  return err instanceof Error ? err.message : 'Something went wrong';
}
