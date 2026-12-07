import { useAuthStore } from "./auth-store";

const BASE = "/api/v1";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

type Query = Record<string, string | number | boolean | null | undefined>;

interface RequestOptions {
  method?: string;
  body?: unknown;
  form?: FormData;
  query?: Query;
  auth?: boolean;
}

function buildUrl(path: string, query?: Query) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== null && value !== "") params.set(key, String(value));
  }
  const qs = params.toString();
  return `${BASE}${path}${qs ? `?${qs}` : ""}`;
}

// FastAPI sends {detail: "text"} or, for validation errors, {detail: [{msg, loc}, ...]}.
async function errorMessage(res: Response): Promise<string> {
  try {
    const data = await res.json();
    if (typeof data.detail === "string") return data.detail;
    if (Array.isArray(data.detail) && data.detail.length) {
      return data.detail
        .map((d: { msg?: string }) =>
          (d.msg ?? "Invalid value")
            .replace(/^Value error, /, "")
            .replace(/^value is not a valid email address[\s\S]*/, "Enter a valid email address"),
        )
        .join(". ");
    }
  } catch {
    /* not JSON */
  }
  if (res.status === 429) return "Too many attempts. Please wait a moment and try again.";
  if (res.status >= 500) return "Something went wrong on our side. Please try again.";
  return `Request failed (${res.status})`;
}

// Several requests can hit 401 at the same time; they share one refresh call, because
// the refresh token rotates and using it twice would look like token theft.
let refreshing: Promise<string | null> | null = null;

export function refreshAccessToken(): Promise<string | null> {
  if (!refreshing) {
    refreshing = fetch(`${BASE}/auth/refresh`, { method: "POST", credentials: "same-origin" })
      .then(async (res) => {
        const token = res.ok ? ((await res.json()).access_token as string) : null;
        useAuthStore.getState().setAccessToken(token);
        return token;
      })
      .catch(() => null)
      .finally(() => {
        refreshing = null;
      });
  }
  return refreshing;
}

async function send(path: string, opts: RequestOptions, token: string | null) {
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let body: BodyInit | undefined;
  if (opts.form) body = opts.form;
  else if (opts.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(opts.body);
  }
  return fetch(buildUrl(path, opts.query), {
    method: opts.method ?? (body ? "POST" : "GET"),
    headers,
    body,
    credentials: "same-origin",
  });
}

export async function api<T = unknown>(path: string, opts: RequestOptions = {}): Promise<T> {
  const useAuth = opts.auth !== false;
  let token = useAuth ? useAuthStore.getState().accessToken : null;
  let res = await send(path, opts, token);

  if (res.status === 401 && useAuth) {
    token = await refreshAccessToken();
    if (!token) throw new ApiError(401, "Your session has ended. Please sign in again.");
    res = await send(path, opts, token);
  }
  if (!res.ok) throw new ApiError(res.status, await errorMessage(res));
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

/** Downloads need the Authorization header, so they can't be plain links. */
export async function downloadFile(path: string, fallbackName: string) {
  let token = useAuthStore.getState().accessToken;
  let res = await send(path, {}, token);
  if (res.status === 401) {
    token = await refreshAccessToken();
    res = await send(path, {}, token);
  }
  if (!res.ok) throw new ApiError(res.status, await errorMessage(res));
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fallbackName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
