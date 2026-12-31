export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly fields: Record<string, string[]> = {},
    public readonly requestId?: string,
  ) {
    super(message);
  }
}

let cachedCsrfToken: string | null = null;

async function ensureCsrfToken(): Promise<string> {
  if (cachedCsrfToken) {
    return cachedCsrfToken;
  }
  const res = await fetch('/api/v1/auth/csrf', {
    method: 'GET',
    credentials: 'include',
  });
  const json = (await res.json()) as { data?: { csrfToken?: string } };
  const token = json.data?.csrfToken;
  if (!token) {
    throw new Error('Failed to obtain CSRF token');
  }
  cachedCsrfToken = token;
  return token;
}

export function clearCsrfCache(): void {
  cachedCsrfToken = null;
}

export async function apiRequest<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
    body?: unknown;
  } = {},
): Promise<T> {
  const method = options.method ?? 'GET';
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };

  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  if (method !== 'GET') {
    headers['x-csrf-token'] = await ensureCsrfToken();
  }

  const res = await fetch(path, {
    method,
    headers,
    credentials: 'include',
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const text = await res.text();
  const parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {};

  if (!res.ok) {
    const errObj = (parsed.error as Record<string, unknown> | undefined) ?? {};
    throw new ApiError(
      res.status,
      (errObj.code as string) ?? (parsed.code as string) ?? 'REQUEST_FAILED',
      (errObj.message as string) ?? (parsed.message as string) ?? `HTTP ${res.status}`,
      (errObj.fields as Record<string, string[]>) ?? {},
      errObj.requestId as string | undefined,
    );
  }

  if ('data' in parsed) {
    return parsed.data as T;
  }
  return parsed as T;
}
