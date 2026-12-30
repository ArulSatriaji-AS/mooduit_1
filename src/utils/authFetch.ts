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

  const nextInit: RequestInit = { ...init };
  if (!nextInit.credentials) {
    nextInit.credentials = 'include';
  }
  nextInit.headers = getAuthHeaders(
    nextInit.headers ?? (input instanceof Request ? input.headers : undefined),
  );

  const response = await nativeFetch(input, nextInit);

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
