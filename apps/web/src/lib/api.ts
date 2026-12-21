/**
 * The only module that talks to the TTMM server. Same-origin `/api` (Vite proxies it in dev;
 * in production the API container serves the app), cookies for auth, `X-CSRF` on every call.
 */

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** Thrown when the request never reached the server (offline, DNS, server down). */
export class NetworkError extends Error {
  constructor() {
    super('Can’t reach TTMM right now');
    this.name = 'NetworkError';
  }
}

let refreshing: Promise<boolean> | null = null;

/**
 * One refresh at a time: shared by every request in this tab that got a 401, and queued behind
 * other tabs (Web Locks), since each refresh replaces the refresh token for all of them.
 * `retry` runs first once the lock is held: if another tab just refreshed, it already succeeds.
 */
function refreshSession(retry: () => Promise<Response>): Promise<boolean> {
  const run = async () => {
    const again = await retry().catch(() => null);
    if (again && again.status !== 401) return true;
    return raw('/api/auth/refresh', { method: 'POST' })
      .then((r) => r.ok)
      .catch(() => false);
  };
  refreshing ??= (navigator.locks ? (navigator.locks.request('ttmm-auth-refresh', run) as unknown as Promise<boolean>) : run()).finally(() => {
    refreshing = null;
  });
  return refreshing!;
}

async function raw(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('X-CSRF', '1');
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  try {
    return await fetch(path, { ...init, headers, credentials: 'same-origin' });
  } catch {
    throw new NetworkError();
  }
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res = await raw(path, init);
  if (res.status === 401 && !path.startsWith('/api/auth/')) {
    if (await refreshSession(() => raw('/api/me'))) res = await raw(path, init);
  }
  const body = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) {
    // A 5xx without our JSON error body means a proxy or load balancer couldn't reach the API.
    if (res.status >= 500 && !body.error) throw new ApiError(res.status, 'TTMM’s server isn’t responding. Try again in a moment.');
    throw new ApiError(res.status, body.error ?? `Request failed (${res.status})`);
  }
  return body as T;
}

/** A binary response (bill photos), with the same session renewal as JSON calls. */
export async function apiBlob(path: string): Promise<Blob> {
  let res = await raw(path);
  if (res.status === 401 && (await refreshSession(() => raw('/api/me')))) res = await raw(path);
  if (!res.ok) throw new ApiError(res.status, `Request failed (${res.status})`);
  return res.blob();
}

export const apiPost = <T>(path: string, data?: unknown) =>
  api<T>(path, { method: 'POST', body: data === undefined ? undefined : JSON.stringify(data) });
export const apiPatch = <T>(path: string, data: unknown) => api<T>(path, { method: 'PATCH', body: JSON.stringify(data) });
export const apiDelete = <T>(path: string) => api<T>(path, { method: 'DELETE' });
