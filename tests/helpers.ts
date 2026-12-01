import { type APIRequestContext, expect, type Page } from "@playwright/test";

interface EvalCredentials {
  admin: { username: string; password: string };
  auditor: { username: string; password: string };
  technician: { username: string; password: string };
}

interface ApiStorageLocation {
  code: string;
  is_transfer_point: boolean;
  is_occupied: boolean;
  pallet: {
    id: number;
    pallet_number: string;
    barcode: string;
  } | null;
}

interface ApiMapResponse {
  capacity: number;
  occupied_count: number;
  free_count: number;
  locations: ApiStorageLocation[];
}

interface ApiUser {
  id: number;
  username: string;
  is_active: boolean;
}

function requireEnv(name: string, trim = true): string {
  const raw = process.env[name];
  if (!raw || !raw.trim()) {
    throw new Error(`Missing required environment variable for Playwright tests: ${name}`);
  }
  return trim ? raw.trim() : raw;
}

export function getApiBaseUrl(): string {
  const raw =
    process.env.API_BASE_URL ||
    process.env.VITE_API_BASE_URL ||
    process.env.REACT_APP_API_BASE_URL ||
    "http://127.0.0.1:8000";
  return raw.trim().replace(/\/+$/, "");
}

export function getEvalCredentials(): EvalCredentials {
  return {
    admin: {
      username: requireEnv("EVAL_ADMIN_USERNAME"),
      password: requireEnv("EVAL_ADMIN_PASSWORD", false),
    },
    auditor: {
      username: requireEnv("EVAL_AUDITOR_USERNAME"),
      password: requireEnv("EVAL_AUDITOR_PASSWORD", false),
    },
    technician: {
      username: requireEnv("EVAL_TECHNICIAN_USERNAME"),
      password: requireEnv("EVAL_TECHNICIAN_PASSWORD", false),
    },
  };
}

export async function apiLogin(
  request: APIRequestContext,
  username: string,
  password: string,
): Promise<{ token: string; role: string }> {
  const res = await request.post(`${getApiBaseUrl()}/api/auth/login/`, {
    data: { username, password },
  });
  expect(res.ok(), `API login failed for ${username}: ${res.status()}`).toBeTruthy();
  const body = (await res.json()) as { token: string; user: { role: string } };
  return { token: body.token, role: body.user.role };
}

export async function ensureFreeLocations(
  request: APIRequestContext,
  token: string,
  count = 1,
): Promise<string[]> {
  const apiBase = getApiBaseUrl();
  const mapRes = await request.get(`${apiBase}/api/warehouse/map/`, {
    headers: { Authorization: `Token ${token}` },
  });
  expect(mapRes.ok()).toBeTruthy();
  const mapData = (await mapRes.json()) as ApiMapResponse;

  const storageCells = mapData.locations.filter((loc) => !loc.is_transfer_point);
  const freeCodes = storageCells
    .filter((loc) => !loc.is_occupied)
    .map((loc) => loc.code)
    .reverse();

  if (freeCodes.length >= count) {
    return freeCodes.slice(0, count);
  }

  const occupiedCells = storageCells.filter((loc) => loc.is_occupied && loc.pallet);
  const selected = [...freeCodes];

  for (const loc of occupiedCells) {
    if (selected.length >= count) {
      break;
    }
    if (!loc.pallet) {
      continue;
    }
    const unloadRes = await request.post(`${apiBase}/api/warehouse/unload/`, {
      headers: { Authorization: `Token ${token}` },
      data: {
        location_code: loc.code,
        expected_pallet_id: loc.pallet.id,
      },
    });
    expect(unloadRes.ok()).toBeTruthy();
    selected.push(loc.code);
  }

  if (selected.length < count) {
    throw new Error(`Requested ${count} free locations, only ${selected.length} available.`);
  }
  return selected;
}

export async function cleanupTestPallets(
  request: APIRequestContext,
  token: string,
  palletPrefix: string,
): Promise<void> {
  const apiBase = getApiBaseUrl();
  const mapRes = await request.get(`${apiBase}/api/warehouse/map/`, {
    headers: { Authorization: `Token ${token}` },
  });
  if (!mapRes.ok()) {
    return;
  }
  const mapData = (await mapRes.json()) as ApiMapResponse;
  for (const loc of mapData.locations) {
    if (loc.is_occupied && loc.pallet && loc.pallet.pallet_number.startsWith(palletPrefix)) {
      await request.post(`${apiBase}/api/warehouse/unload/`, {
        headers: { Authorization: `Token ${token}` },
        data: {
          location_code: loc.code,
          expected_pallet_id: loc.pallet.id,
        },
      });
    }
  }
}

export async function deactivateTestUsers(
  request: APIRequestContext,
  adminToken: string,
  userPrefix: string,
): Promise<void> {
  const apiBase = getApiBaseUrl();
  const res = await request.get(`${apiBase}/api/users/`, {
    headers: { Authorization: `Token ${adminToken}` },
  });
  if (!res.ok()) {
    return;
  }
  const users = (await res.json()) as ApiUser[];
  for (const u of users) {
    if (u.is_active && u.username.startsWith(userPrefix)) {
      await request.delete(`${apiBase}/api/users/${u.id}/`, {
        headers: { Authorization: `Token ${adminToken}` },
      });
    }
  }
}

export async function uiLogin(page: Page, username: string, password: string): Promise<void> {
  await page.goto("/login");
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign In" }).click();
  await expect(page.getByTestId("current-username")).toHaveText(username);
}
