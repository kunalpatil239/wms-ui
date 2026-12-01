import { expect, test } from "@playwright/test";

import {
  apiLogin,
  cleanupTestPallets,
  deactivateTestUsers,
  ensureFreeLocations,
  getApiBaseUrl,
  getEvalCredentials,
  uiLogin,
} from "./helpers";

const STABLE_PALLET_PREFIX = "PW-";
const STABLE_USER_PREFIX = "pw_u_";
const RUN_ID = Date.now().toString(36).toUpperCase();

let seq = 0;
function nextTag(label: string): string {
  seq += 1;
  return `${STABLE_PALLET_PREFIX}${RUN_ID}-${label}-${seq}`;
}

test.describe("Warehouse Management System E2E", () => {
  test.afterEach(async ({ request }) => {
    const creds = getEvalCredentials();
    const { token } = await apiLogin(request, creds.admin.username, creds.admin.password);
    await cleanupTestPallets(request, token, STABLE_PALLET_PREFIX);
    await deactivateTestUsers(request, token, STABLE_USER_PREFIX);
  });

  test("enforces RBAC across UI and API and shows Shuttle status", async ({ page, request }) => {
    const creds = getEvalCredentials();
    const apiBase = getApiBaseUrl();

    // Unauthenticated API requests get 401
    const unauthMap = await request.get(`${apiBase}/api/warehouse/map/`);
    expect(unauthMap.status()).toBe(401);

    // 1. Technician role: map + shuttle, no dashboard/users
    await uiLogin(page, creds.technician.username, creds.technician.password);
    await expect(page.getByTestId("load-pallet-btn")).toBeVisible();
    await expect(page.getByRole("link", { name: "Auditor Dashboard" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Users" })).toHaveCount(0);

    await page.getByRole("link", { name: "Shuttle Status" }).click();
    await expect(page.getByTestId("shuttle-identifier")).toContainText("SHUTTLE-");
    await expect(page.getByTestId("shuttle-battery")).toContainText("%");

    await page.goto("/dashboard");
    await expect(page.getByText("Access Restricted")).toBeVisible();

    const techLogin = await apiLogin(request, creds.technician.username, creds.technician.password);
    expect(
      (
        await request.get(`${apiBase}/api/dashboard/`, {
          headers: { Authorization: `Token ${techLogin.token}` },
        })
      ).status(),
    ).toBe(403);
    expect(
      (
        await request.get(`${apiBase}/api/users/`, {
          headers: { Authorization: `Token ${techLogin.token}` },
        })
      ).status(),
    ).toBe(403);

    // 2. Auditor role: read-only map + dashboard (capacity 24), no Load/Unload/Users
    await page.getByRole("button", { name: "Logout" }).click();
    await uiLogin(page, creds.auditor.username, creds.auditor.password);
    await expect(page.getByTestId("load-pallet-btn")).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Users" })).toHaveCount(0);

    await page.getByRole("link", { name: "Auditor Dashboard" }).click();
    await expect(page.getByTestId("dash-occupied-count")).toContainText("/ 24");
    await expect(page.getByTestId("dash-free-count")).toContainText("/ 24");
    await expect(page.getByTestId("pallets-table")).toBeVisible();
    await expect(page.getByTestId("movements-table")).toBeVisible();

    const audLogin = await apiLogin(request, creds.auditor.username, creds.auditor.password);
    expect(
      (
        await request.post(`${apiBase}/api/warehouse/load/`, {
          headers: { Authorization: `Token ${audLogin.token}` },
          data: {
            pallet_number: nextTag("AUD"),
            barcode: nextTag("BCAUD"),
            item_name: "Blocked",
            quantity: 1,
            location_code: "E5",
          },
        })
      ).status(),
    ).toBe(403);
    expect(
      (
        await request.post(`${apiBase}/api/warehouse/unload/`, {
          headers: { Authorization: `Token ${audLogin.token}` },
          data: { location_code: "A2", expected_pallet_id: 1 },
        })
      ).status(),
    ).toBe(403);
    expect(
      (
        await request.get(`${apiBase}/api/users/`, {
          headers: { Authorization: `Token ${audLogin.token}` },
        })
      ).status(),
    ).toBe(403);

    // 3. Admin role: Users page with Protected Demo indicators
    await page.getByRole("button", { name: "Logout" }).click();
    await uiLogin(page, creds.admin.username, creds.admin.password);
    await page.getByRole("link", { name: "Users" }).click();
    await expect(page.getByTestId(`user-row-${creds.admin.username}`)).toContainText(
      "Protected Demo",
    );
  });

  test("loads a pallet, guards A1 & duplicates, and unloads cleanly", async ({ page, request }) => {
    const creds = getEvalCredentials();
    const apiBase = getApiBaseUrl();
    const { token } = await apiLogin(request, creds.admin.username, creds.admin.password);

    // Reserve 2 free locations before opening the UI so 23/24 and 24/24 starts are safe
    const freeCells = await ensureFreeLocations(request, token, 2);
    const targetCell = freeCells[0];
    const secondFree = freeCells[1];
    if (!targetCell || !secondFree) {
      throw new Error("Expected 2 free locations.");
    }

    // Backend rejects A1 storage load
    const a1Res = await request.post(`${apiBase}/api/warehouse/load/`, {
      headers: { Authorization: `Token ${token}` },
      data: {
        pallet_number: nextTag("A1"),
        barcode: nextTag("BCA1"),
        item_name: "A1 Forbidden",
        quantity: 1,
        location_code: "A1",
      },
    });
    expect(a1Res.status()).toBe(400);
    expect(((await a1Res.json()) as { code: string }).code).toBe("transfer_point_forbidden");

    const palletNo = nextTag("PLT");
    const barcode = nextTag("BC");

    await uiLogin(page, creds.technician.username, creds.technician.password);
    await expect(page.getByTestId("cell-A1")).toContainText("TRANSFER");
    await expect(page.getByTestId(`cell-${targetCell}`)).toContainText("FREE");

    // Load pallet via cell click
    await page.getByTestId(`cell-${targetCell}`).click();
    await expect(page.locator("#load-location option[value='A1']")).toHaveCount(0);
    await page.getByLabel("Pallet Number").fill(palletNo);
    await page.getByLabel("Barcode").fill(barcode);
    await page.getByLabel("Item / Product Name").fill("Hydraulic Actuator");
    await page.getByLabel("Quantity").fill("15");
    await page.getByTestId("confirm-load-btn").click();

    await expect(page.getByTestId(`cell-${targetCell}`)).toContainText("OCCUPIED");
    await expect(page.getByTestId(`cell-${targetCell}`)).toContainText(palletNo);
    await expect(page.getByTestId("detail-pallet-number")).toHaveText(palletNo);
    await expect(page.getByTestId("detail-barcode")).toHaveText(barcode);
    await expect(page.getByTestId("detail-quantity")).toHaveText("15");

    // Load via main "Load Pallet" button + selectOption targeting secondFree with duplicate palletNo
    await page.getByTestId("load-pallet-btn").click();
    await page.getByLabel("Pallet Number").fill(palletNo);
    await page.getByLabel("Barcode").fill(nextTag("BC-DIFF"));
    await page.getByLabel("Item / Product Name").fill("Duplicate Test");
    await page.getByLabel("Quantity").fill("2");
    await page.getByLabel("Destination Location").selectOption(secondFree);
    await page.getByTestId("confirm-load-btn").click();
    await expect(page.getByTestId("load-error")).toContainText("already in warehouse stock");
    await page.getByRole("button", { name: "Cancel" }).click();

    // Unload pallet via confirmation dialog and verify API map shows cell free
    await page.getByTestId(`cell-${targetCell}`).click();
    await page.getByTestId("unload-pallet-btn").click();
    await page.getByTestId("confirm-unload-btn").click();
    await expect(page.getByTestId(`cell-${targetCell}`)).toContainText("FREE");

    const mapAfterRes = await request.get(`${apiBase}/api/warehouse/map/`, {
      headers: { Authorization: `Token ${token}` },
    });
    const mapAfter = (await mapAfterRes.json()) as {
      locations: Array<{ code: string; is_occupied: boolean }>;
    };
    const cellAfter = mapAfter.locations.find((loc) => loc.code === targetCell);
    expect(cellAfter?.is_occupied).toBe(false);
  });

  test("reflects cross-session load and unload updates within 5 seconds", async ({
    browser,
    request,
  }) => {
    const creds = getEvalCredentials();
    const { token } = await apiLogin(request, creds.admin.username, creds.admin.password);
    const [targetCell] = await ensureFreeLocations(request, token, 1);
    if (!targetCell) {
      throw new Error("Expected 1 free location.");
    }

    const palletNo = nextTag("SYNC");
    const barcode = nextTag("BCSYNC");

    const auditorContext = await browser.newContext();
    const techContext = await browser.newContext();
    const auditorPage = await auditorContext.newPage();
    const techPage = await techContext.newPage();

    try {
      await uiLogin(auditorPage, creds.auditor.username, creds.auditor.password);
      await uiLogin(techPage, creds.technician.username, creds.technician.password);

      await expect(auditorPage.getByTestId(`cell-${targetCell}`)).toContainText("FREE");

      await techPage.getByTestId(`cell-${targetCell}`).click();
      await techPage.getByLabel("Pallet Number").fill(palletNo);
      await techPage.getByLabel("Barcode").fill(barcode);
      await techPage.getByLabel("Item / Product Name").fill("Sync Sensor");
      await techPage.getByLabel("Quantity").fill("7");
      await techPage.getByTestId("confirm-load-btn").click();

      await expect(auditorPage.getByTestId(`cell-${targetCell}`)).toContainText("OCCUPIED", {
        timeout: 5_000,
      });
      await expect(auditorPage.getByTestId(`cell-${targetCell}`)).toContainText(palletNo, {
        timeout: 5_000,
      });

      await techPage.getByTestId("unload-pallet-btn").click();
      await techPage.getByTestId("confirm-unload-btn").click();

      await expect(auditorPage.getByTestId(`cell-${targetCell}`)).toContainText("FREE", {
        timeout: 5_000,
      });
    } finally {
      await auditorContext.close();
      await techContext.close();
    }
  });

  test("recovers cleanly from ABA stale unload conflict", async ({ page, request }) => {
    const creds = getEvalCredentials();
    const apiBase = getApiBaseUrl();
    const { token } = await apiLogin(request, creds.admin.username, creds.admin.password);
    const [targetCell] = await ensureFreeLocations(request, token, 1);
    if (!targetCell) {
      throw new Error("Expected 1 free location.");
    }

    const pallet1 = nextTag("ABA1");
    const pallet2 = nextTag("ABA2");

    const load1Res = await request.post(`${apiBase}/api/warehouse/load/`, {
      headers: { Authorization: `Token ${token}` },
      data: {
        pallet_number: pallet1,
        barcode: nextTag("BC1"),
        item_name: "Original Item",
        quantity: 3,
        location_code: targetCell,
      },
    });
    expect(load1Res.ok()).toBeTruthy();
    const load1Data = (await load1Res.json()) as { pallet: { id: number } };

    await uiLogin(page, creds.technician.username, creds.technician.password);
    await page.getByTestId(`cell-${targetCell}`).click();
    await page.getByTestId("unload-pallet-btn").click();

    const unload1Res = await request.post(`${apiBase}/api/warehouse/unload/`, {
      headers: { Authorization: `Token ${token}` },
      data: { location_code: targetCell, expected_pallet_id: load1Data.pallet.id },
    });
    expect(unload1Res.ok()).toBeTruthy();

    const load2Res = await request.post(`${apiBase}/api/warehouse/load/`, {
      headers: { Authorization: `Token ${token}` },
      data: {
        pallet_number: pallet2,
        barcode: nextTag("BC2"),
        item_name: "Replacement Item",
        quantity: 9,
        location_code: targetCell,
      },
    });
    expect(load2Res.ok()).toBeTruthy();

    await page.getByTestId("confirm-unload-btn").click();
    await expect(page.getByTestId("map-banner")).toContainText("changed in another session");
    await expect(page.getByTestId(`cell-${targetCell}`)).toContainText(pallet2);

    const mapRes = await request.get(`${apiBase}/api/warehouse/map/`, {
      headers: { Authorization: `Token ${token}` },
    });
    const mapData = (await mapRes.json()) as {
      locations: Array<{ code: string; pallet: { pallet_number: string } | null }>;
    };
    const slot = mapData.locations.find((loc) => loc.code === targetCell);
    expect(slot?.pallet?.pallet_number).toBe(pallet2);
  });

  test("admin user creation and immediate access revocation redirects active session", async ({
    browser,
    request,
  }) => {
    const creds = getEvalCredentials();
    const apiBase = getApiBaseUrl();
    const tempUsername = `${STABLE_USER_PREFIX}${RUN_ID.toLowerCase()}`;
    const tempPassword = `Temp_${RUN_ID}_Pass99!`;

    const adminContext = await browser.newContext();
    const workerContext = await browser.newContext();
    const adminPage = await adminContext.newPage();
    const workerPage = await workerContext.newPage();

    try {
      await uiLogin(adminPage, creds.admin.username, creds.admin.password);
      await adminPage.getByRole("link", { name: "Users" }).click();
      await adminPage.getByRole("button", { name: "Create User" }).click();
      const createDialog = adminPage.getByRole("dialog");
      await createDialog.getByLabel("Username").fill(tempUsername);
      await createDialog.getByLabel(/Password/).fill(tempPassword);
      await createDialog.getByRole("button", { name: "Create User" }).click();
      await expect(adminPage.getByTestId(`user-row-${tempUsername}`)).toBeVisible();

      await uiLogin(workerPage, tempUsername, tempPassword);

      await adminPage
        .getByTestId(`user-row-${tempUsername}`)
        .getByRole("button", { name: "Remove Access" })
        .click();
      await adminPage.getByRole("button", { name: "Confirm Remove" }).click();
      await expect(adminPage.getByTestId(`user-row-${tempUsername}`)).toContainText("Inactive");

      await expect(workerPage).toHaveURL(/\/login$/, { timeout: 5_000 });

      const retryLogin = await request.post(`${apiBase}/api/auth/login/`, {
        data: { username: tempUsername, password: tempPassword },
      });
      expect(retryLogin.status()).toBe(401);
    } finally {
      await adminContext.close();
      await workerContext.close();
    }
  });

  test("renders cleanly at mobile 375x812 viewport with visible non-color state text", async ({
    page,
    request,
  }) => {
    const creds = getEvalCredentials();
    const apiBase = getApiBaseUrl();
    const { token } = await apiLogin(request, creds.admin.username, creds.admin.password);
    const [targetCell, freeCell] = await ensureFreeLocations(request, token, 2);
    if (!targetCell || !freeCell) {
      throw new Error("Expected 2 free locations.");
    }
    const mobilePallet = nextTag("MOB");

    const loadRes = await request.post(`${apiBase}/api/warehouse/load/`, {
      headers: { Authorization: `Token ${token}` },
      data: {
        pallet_number: mobilePallet,
        barcode: nextTag("BCMOB"),
        item_name: "Mobile Check Item",
        quantity: 4,
        location_code: targetCell,
      },
    });
    expect(loadRes.ok()).toBeTruthy();

    await page.setViewportSize({ width: 375, height: 812 });
    await uiLogin(page, creds.auditor.username, creds.auditor.password);
    await expect(page.getByTestId("cell-A1")).toBeVisible();

    const noHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    );
    expect(noHorizontalOverflow).toBe(true);

    // Visible non-color text indicators at 375px
    await expect(page.getByTestId("cell-A1").getByText("XFER", { exact: true })).toBeVisible();
    await expect(
      page.getByTestId(`cell-${freeCell}`).getByText("FREE", { exact: true }),
    ).toBeVisible();
    const cellLoc = page.getByTestId(`cell-${targetCell}`);
    await expect(cellLoc.getByText("OCC", { exact: true })).toBeVisible();

    // Tap occupied cell and confirm details appear
    await cellLoc.click();
    await expect(page.getByTestId("detail-pallet-number")).toHaveText(mobilePallet);
  });
});
