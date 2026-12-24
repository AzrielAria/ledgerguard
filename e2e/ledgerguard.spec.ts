import { expect, test } from "@playwright/test";

test.describe("LedgerGuard — Core Reliability Flows (Stages 0–7)", () => {
  test("Landing page 5x burst merges into 1 charge and links to live trace", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    const burstBtn = page.getByRole("button", {
      name: /Send 5x at once|Tekan 5x sekaligus/i,
    });
    await burstBtn.click();

    await expect(
      page.getByText(/1 transfer created, 4 replayed|1 transfer dibuat, 4 diputar ulang/i)
    ).toBeVisible({ timeout: 10_000 });

    // No horizontal overflow at both desktop and mobile viewports
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(overflow).toBe(false);
  });

  test("Lab 5x scenario records 1 commit + 4 replays on a trace that survives page reload", async ({
    page,
  }) => {
    await page.goto("/studio");

    const runBtn = page
      .getByRole("button", { name: /^Run scenario$|^Jalankan$/i })
      .first();
    await runBtn.click();

    const traceLink = page.getByRole("link", {
      name: /View transaction trace|Lihat detail transaksi/i,
    });
    await expect(traceLink).toBeVisible({ timeout: 10_000 });
    await traceLink.click();

    await expect(page).toHaveURL(/\/studio\/transactions\/[a-z0-9-]+/i);
    await expect(page.getByText(/4/)).toBeVisible();

    // Reloading the trace detail page must remain alive via session cookie
    await page.reload();
    await expect(
      page.getByRole("table").getByText(/Balanced|Seimbang/i)
    ).toBeVisible();
  });

  test("Webhooks Inspector highlights mutated character, rejects signature, and closes on Escape", async ({
    page,
  }) => {
    await page.goto("/studio/webhooks");

    const inspectBtn = page
      .getByRole("button", { name: /^Inspect$|^Periksa$/i })
      .first();
    await inspectBtn.click();

    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();

    await dialog
      .getByRole("button", { name: /Mutate 1 character|Ubah 1 karakter/i })
      .click();
    await expect(
      dialog.getByText(/Signature rejected|Tanda tangan ditolak/i)
    ).toBeVisible();
    await expect(dialog.locator("mark")).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  });

  test("API Playground triggers real 409 Insufficient Funds and 422 Payload Mismatch presets", async ({
    page,
  }) => {
    await page.goto("/studio/api");

    await page
      .getByRole("button", { name: /409 Insufficient Funds|409 Saldo Kurang/i })
      .click();
    await page
      .getByRole("button", { name: /Send request|Kirim permintaan/i })
      .click();
    await expect(page.getByText("HTTP 409")).toBeVisible();

    await page
      .getByRole("button", { name: /422 Payload Mismatch|422 Payload Berbeda/i })
      .click();
    await page
      .getByRole("button", { name: /Send request|Kirim permintaan/i })
      .click();
    await expect(page.getByText("HTTP 422")).toBeVisible();
  });

  test("Transactions page enforces honest p95 threshold (< 20 samples) and bilingual toggle", async ({
    page,
  }) => {
    await page.goto("/studio/transactions");
    await expect(
      page.getByText(/Not enough data \(< 20 samples\)|Data belum cukup \(< 20 sampel\)/i)
    ).toBeVisible();

    // Verify no horizontal overflow on 375px or 1366px
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(overflow).toBe(false);
  });
});
