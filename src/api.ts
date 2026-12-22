let inMemorySessionToken: string | null = null;

export function setSessionToken(token: string | null) {
  inMemorySessionToken = token && token.trim() ? token.trim() : null;
}

export function getSessionToken(): string | null {
  return inMemorySessionToken;
}

export function getAuthHeaders(
  extra: Record<string, string> = {}
): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
    ...extra,
  };
  if (inMemorySessionToken && !headers.Authorization && !headers.authorization) {
    headers.Authorization = `Bearer ${inMemorySessionToken}`;
  }
  return headers;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export async function apiRequest<T = unknown>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = getAuthHeaders(
    (options.headers as Record<string, string> | undefined) ?? {}
  );
  if (options.body && !headers['Content-Type'] && !headers['content-type']) {
    headers['Content-Type'] = 'application/json';
  }
  const signal =
    options.signal ??
    (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
      ? AbortSignal.timeout(15_000)
      : undefined);

  const res = await fetch(url, {
    credentials: 'include',
    ...options,
    signal,
    headers,
  });
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { error: text || 'Unexpected server response' };
  }
  if (!res.ok) {
    const errMsg =
      (data as { error?: string })?.error ||
      `Request failed (${res.status})`;
    throw new ApiError(errMsg, res.status);
  }
  return data as T;
}
