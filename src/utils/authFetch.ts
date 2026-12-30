const AUTH_RESPONSE_PATHS = new Set([
  '/api/auth',
  '/api/login',
  '/api/register',
  '/api/demo-login',
  '/api/google-login',
]);

export function normalizeEmail(raw: unknown): string {
  return String(raw || '').trim().toLowerCase();
}

const SESSION_TOKEN_STORAGE_KEY = 'mooduit_session_token';

let inMemorySessionToken: string | null = null;
let installed = false;
const nativeFetch =
  typeof window !== 'undefined' && typeof window.fetch === 'function'
    ? window.fetch.bind(window)
    : globalThis.fetch.bind(globalThis);

function readStoredSessionToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const direct = window.localStorage.getItem(SESSION_TOKEN_STORAGE_KEY)?.trim();
    if (direct && direct.includes('.')) return direct;
    const legacy = window.localStorage.getItem('userToken')?.trim();
    if (legacy && legacy.includes('.')) return legacy;
  } catch {
    return null;
  }
  return null;
}

export function setInMemorySessionToken(token: string | null | undefined): void {
  const clean = typeof token === 'string' ? token.trim() : '';
  inMemorySessionToken = clean || null;
  if (typeof window !== 'undefined') {
    try {
      if (clean) {
        window.localStorage.setItem(SESSION_TOKEN_STORAGE_KEY, clean);
        window.localStorage.setItem('userToken', clean);
      } else {
        window.localStorage.removeItem(SESSION_TOKEN_STORAGE_KEY);
        window.localStorage.removeItem('userToken');
      }
    } catch {
      // ignore storage quota errors
    }
  }
}

export function getInMemorySessionToken(): string | null {
  if (inMemorySessionToken) return inMemorySessionToken;
  const restored = readStoredSessionToken();
  if (restored) {
    inMemorySessionToken = restored;
  }
  return inMemorySessionToken;
}

export function clearInMemorySessionToken(): void {
  inMemorySessionToken = null;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(SESSION_TOKEN_STORAGE_KEY);
      window.localStorage.removeItem('userToken');
    } catch {
      // ignore storage quota errors
    }
  }
}

export function getAuthHeaders(extra?: HeadersInit): Headers {
  const headers = new Headers(extra);
  const token = getInMemorySessionToken();
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (typeof window !== 'undefined') {
    try {
      const storedEmail = normalizeEmail(window.localStorage.getItem('userEmail'));
      if (storedEmail && !headers.has('user-email')) {
        headers.set('user-email', storedEmail);
      }
      const storedUserId = (window.localStorage.getItem('userId') || '').trim();
      if (!headers.has('x-user-id') && (storedUserId || storedEmail)) {
        headers.set('x-user-id', storedUserId || storedEmail);
      }
    } catch {
      // ignore storage access errors
    }
  }
  return headers;
}

const SKIP_REFRESH_PATHS = new Set([
  '/api/auth',
  '/api/auth/session',
  '/api/auth/refresh',
  '/api/login',
  '/api/register',
  '/api/demo-login',
  '/api/google-login',
  '/api/logout',
  '/api/ping',
]);

export function decodeTokenEmailHint(token: string | null | undefined): string | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.trim().split('.');
  if (parts.length !== 2 || !parts[0]) return null;
  try {
    const b64 = parts[0].replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const jsonStr = typeof atob === 'function' ? atob(padded) : '';
    if (!jsonStr) return null;
    const payload = JSON.parse(jsonStr);
    if (typeof payload?.exp === 'number' && Date.now() > payload.exp) {
      return null;
    }
    return payload?.email ? normalizeEmail(payload.email) : null;
  } catch {
    return null;
  }
}

let activeRefreshPromise: Promise<string | null> | null = null;

export async function refreshSessionToken(): Promise<string | null> {
  if (typeof window === 'undefined') return null;
  if (activeRefreshPromise) return activeRefreshPromise;

  activeRefreshPromise = (async () => {
    try {
      const headers = new Headers();
      const existing = getInMemorySessionToken();
      if (existing) {
        headers.set('Authorization', `Bearer ${existing}`);
      }
      const res = await nativeFetch('/api/auth/session', {
        method: 'GET',
        credentials: 'include',
        headers,
      });
      if (!res.ok) return null;
      const data = await res.json().catch(() => null);
      if (data && typeof data.sessionToken === 'string' && data.sessionToken.trim()) {
        const cleanToken = data.sessionToken.trim();
        setInMemorySessionToken(cleanToken);
        try {
          if (data.id) window.localStorage.setItem('userId', String(data.id));
          if (data.email) window.localStorage.setItem('userEmail', normalizeEmail(data.email));
        } catch {
          // ignore storage access errors
        }
        return cleanToken;
      }
      return null;
    } catch {
      return null;
    } finally {
      activeRefreshPromise = null;
    }
  })();

  return activeRefreshPromise;
}

function getApiPathname(input: RequestInfo | URL): string | null {
  try {
    const rawUrl =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    if (rawUrl.startsWith('/api/')) {
      return rawUrl.split('?')[0];
    }
    if (typeof window !== 'undefined') {
      const parsed = new URL(rawUrl, window.location.origin);
      if (parsed.origin === window.location.origin && parsed.pathname.startsWith('/api/')) {
        return parsed.pathname;
      }
    }
  } catch {
    return null;
  }
  return null;
}

export async function authFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const pathname = getApiPathname(input);
  if (!pathname) {
    return nativeFetch(input, init);
  }

  const canRefresh = !SKIP_REFRESH_PATHS.has(pathname);
  const storedEmail =
    typeof window !== 'undefined' ? normalizeEmail(window.localStorage.getItem('userEmail')) : '';

  if (canRefresh && storedEmail) {
    const currentToken = getInMemorySessionToken();
    const tokenEmail = decodeTokenEmailHint(currentToken);
    if (!currentToken || (tokenEmail && tokenEmail !== storedEmail)) {
      await refreshSessionToken();
    }
  }

  const buildInit = (): RequestInit => {
    const nextInit: RequestInit = { ...init };
    if (!nextInit.credentials) {
      nextInit.credentials = 'include';
    }
    nextInit.headers = getAuthHeaders(
      nextInit.headers ?? (input instanceof Request ? input.headers : undefined),
    );
    return nextInit;
  };

  let response = await nativeFetch(input, buildInit());

  if (canRefresh && response.status === 401) {
    const refreshed = await refreshSessionToken();
    if (refreshed) {
      response = await nativeFetch(input, buildInit());
    }
  }

  if (pathname === '/api/logout' && response.ok) {
    clearInMemorySessionToken();
  } else if (AUTH_RESPONSE_PATHS.has(pathname) && response.ok) {
    response
      .clone()
      .json()
      .then((data: any) => {
        if (data && typeof data.sessionToken === 'string' && data.sessionToken.trim()) {
          setInMemorySessionToken(data.sessionToken);
        }
      })
      .catch(() => {});
  }

  return response;
}

export function installAuthFetch(): void {
  if (installed || typeof window === 'undefined' || typeof window.fetch !== 'function') {
    return;
  }
  installed = true;

  try {
    const descriptor =
      Object.getOwnPropertyDescriptor(window, 'fetch') ||
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(window), 'fetch');

    if (descriptor && (descriptor.configurable === false || descriptor.set === undefined && descriptor.get !== undefined || !descriptor.writable)) {
      return;
    }

    Object.defineProperty(window, 'fetch', {
      value: authFetch,
      writable: true,
      configurable: true,
      enumerable: descriptor?.enumerable ?? true,
    });
  } catch {
    // Gracefully skip global override in read-only iframe/browser sandboxes.
    // Callers using authFetch() and HttpOnly session cookies remain authenticated.
  }
}
