const TOKEN_STORAGE_KEY = "wms_auth_token";
const USER_STORAGE_KEY = "wms_auth_user";

export const API_BASE_URL = __API_BASE_URL__;

export class ApiError extends Error {
  status: number;
  code: string | undefined;
  fieldErrors: Record<string, string[]>;

  constructor(
    status: number,
    message: string,
    code?: string,
    fieldErrors: Record<string, string[]> = {},
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.fieldErrors = fieldErrors;
  }
}

let unauthorizedHandler: (() => void) | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function saveAuthSession(token: string, userJson: string): void {
  try {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
    localStorage.setItem(USER_STORAGE_KEY, userJson);
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function getStoredUserJson(): string | null {
  try {
    return localStorage.getItem(USER_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function clearAuthSession(): void {
  try {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    localStorage.removeItem(USER_STORAGE_KEY);
  } catch {
    // Ignore storage errors during teardown
  }
}

function parseErrorBody(
  status: number,
  body: unknown,
): { detail: string; code?: string; fieldErrors: Record<string, string[]> } {
  if (typeof body === "object" && body !== null) {
    const record = body as Record<string, unknown>;
    const code = typeof record.code === "string" ? record.code : undefined;
    if (typeof record.detail === "string" && record.detail.trim()) {
      return { detail: record.detail, code, fieldErrors: {} };
    }
    const fieldErrors: Record<string, string[]> = {};
    const messages: string[] = [];
    for (const [key, val] of Object.entries(record)) {
      if (Array.isArray(val)) {
        const strs = val.map((item) => String(item));
        fieldErrors[key] = strs;
        messages.push(`${key}: ${strs.join(", ")}`);
      } else if (typeof val === "string") {
        fieldErrors[key] = [val];
        messages.push(`${key}: ${val}`);
      }
    }
    if (messages.length > 0) {
      return { detail: messages.join(" | "), code, fieldErrors };
    }
  }
  return { detail: `Request failed with status ${status}.`, fieldErrors: {} };
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  { skipAuthRedirect = false }: { skipAuthRedirect?: boolean } = {},
): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(options.headers);
  if (!headers.has("Content-Type") && options.body !== undefined) {
    headers.set("Content-Type", "application/json");
  }
  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Token ${token}`);
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers,
    });
  } catch {
    throw new ApiError(
      0,
      "Unable to reach the warehouse API server. Please check connectivity or try again.",
      "network_error",
    );
  }

  const contentType = response.headers.get("content-type") ?? "";
  let parsedBody: unknown = null;
  if (contentType.includes("application/json")) {
    try {
      parsedBody = await response.json();
    } catch {
      parsedBody = null;
    }
  }

  if (!response.ok) {
    const parsed = parseErrorBody(response.status, parsedBody);
    if (response.status === 401 && !skipAuthRedirect && path !== "/api/auth/login/") {
      unauthorizedHandler?.();
    }
    throw new ApiError(response.status, parsed.detail, parsed.code, parsed.fieldErrors);
  }

  return parsedBody as T;
}
