const apiBase = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api/v1";

type ApiErrorPayload = {
  error?: {
    code?: string;
    message?: string;
    details?: { field?: string; message?: string }[];
  };
};

export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly details?: { field?: string; message?: string }[];

  constructor(status: number, payload: ApiErrorPayload) {
    super(payload.error?.details?.[0]?.message ?? payload.error?.message ?? "Không thể kết nối dịch vụ.");
    this.name = "ApiError";
    this.status = status;
    this.code = payload.error?.code;
    this.details = payload.error?.details;
  }
}

type RequestOptions = Omit<RequestInit, "body"> & { body?: unknown; retryAuth?: boolean };

let csrfToken: string | null = null;
let refreshInFlight: Promise<boolean> | null = null;

async function loadCsrfToken(): Promise<string> {
  if (csrfToken) return csrfToken;
  const response = await fetch(`${apiBase}/auth/csrf`, { credentials: "include" });
  if (!response.ok) throw new ApiError(response.status, await response.json().catch(() => ({})));
  const data = (await response.json()) as { csrfToken: string };
  csrfToken = data.csrfToken;
  return csrfToken;
}

export function updateCsrfToken(token: string): void {
  csrfToken = token;
}

async function tryRefreshSession(): Promise<boolean> {
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      try {
        const token = await loadCsrfToken();
        const response = await fetch(`${apiBase}/auth/refresh`, {
          method: "POST",
          credentials: "include",
          headers: { "x-csrf-token": token },
        });
        if (!response.ok) {
          csrfToken = null;
          return false;
        }
        const data = (await response.json()) as { csrfToken: string };
        updateCsrfToken(data.csrfToken);
        return true;
      } catch {
        csrfToken = null;
        return false;
      } finally {
        refreshInFlight = null;
      }
    })();
  }
  return refreshInFlight;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { body, retryAuth = true, ...init } = options;
  const method = (init.method ?? "GET").toUpperCase();
  const headers = new Headers(init.headers);
  if (body !== undefined) headers.set("Content-Type", "application/json");
  if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
    headers.set("x-csrf-token", await loadCsrfToken());
  }

  let response: Response;
  try {
    response = await fetch(`${apiBase}${path}`, {
      ...init,
      method,
      headers,
      credentials: "include",
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
  } catch {
    throw new Error("Không kết nối được máy chủ. Hãy kiểm tra API đang chạy tại cổng 3001.");
  }

  if (response.status === 401 && retryAuth && !path.startsWith("/auth/")) {
    if (await tryRefreshSession()) {
      return apiRequest<T>(path, { ...options, retryAuth: false });
    }
  }

  if (!response.ok) {
    const payload = (await response.json().catch(() => ({}))) as ApiErrorPayload;
    throw new ApiError(response.status, payload);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export function resetApiSession(): void {
  csrfToken = null;
}
