import { expect, test } from "@playwright/test";

// T01 验收：四种语言路由都能打开；受保护页面未登录时跳转登录。
for (const locale of ["en", "zh", "vi", "id"]) {
  test(`home opens in ${locale}`, async ({ page }) => {
    const res = await page.goto(`/${locale}`);
    expect(res?.status()).toBe(200);
    await expect(page.locator("html")).toHaveAttribute("lang", locale);
  });
}

test("protected area redirects to login", async ({ page }) => {
  await page.goto("/en/finance/payments");
  await expect(page).toHaveURL(/\/en\/login/);
});
