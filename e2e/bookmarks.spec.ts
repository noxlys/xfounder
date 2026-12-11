import { expect, test } from "@playwright/test";
import { encode } from "next-auth/jwt";

test("claimed status and reminder preference persist across signed-in sessions without leaking to another user", async ({ browser, baseURL }) => {
  const cookieName = "authjs.session-token";
  const secret = "e2e-only-auth-secret-00000000000000000000000000000000";
  const cookie = async (id: string) => ({
    name: cookieName, value: await encode({ secret, salt: cookieName, token: { sub: id, name: `Fixture ${id}`, githubLogin: `fixture-${id}` } }),
    url: baseURL!, httpOnly: true, sameSite: "Lax" as const,
  });
  const first = await browser.newContext();
  const second = await browser.newContext();
  const resumed = await browser.newContext();
  try {
    await first.addCookies([await cookie("bookmark-user-a")]);
    const page = await first.newPage();
    await page.goto("/p/e2e-fixture-benefit");
    await page.getByRole("button", { name: "收藏福利", exact: true }).click();
    await page.getByRole("button", { name: "标记已领取", exact: true }).click();
    await page.getByRole("button", { name: "关闭截止提醒", exact: true }).click();
    await expect(page.getByRole("button", { name: "开启截止提醒" })).toHaveAttribute("aria-pressed", "false");

    await resumed.addCookies([await cookie("bookmark-user-a")]);
    const sameUser = await resumed.newPage();
    await sameUser.goto("/me");
    await expect(sameUser.getByText("已登录 · Fixture bookmark-user-a")).toBeVisible();
    await expect(sameUser.getByRole("button", { name: "取消已领取" })).toBeVisible();
    await expect(sameUser.getByRole("button", { name: "开启截止提醒" })).toBeVisible();
    await expect(sameUser.getByRole("heading", { name: "GitHub 资格匹配" })).toBeVisible();
    await expect(sameUser.getByText("符合", { exact: true }).first()).toBeVisible();
    await expect(sameUser.getByRole("button", { name: "刷新 GitHub 指标" })).toBeVisible();
    await sameUser.getByRole("link", { name: "管理通知订阅" }).click();
    await expect(sameUser.getByRole("heading", { name: "通知订阅", exact: true })).toBeVisible();
    await expect(sameUser.getByRole("heading", { name: "Discord" })).toBeVisible();
    await expect(sameUser.getByRole("heading", { name: "飞书" })).toBeVisible();
    await expect(sameUser.getByRole("heading", { name: "Telegram" })).toBeVisible();
    await expect(sameUser.getByRole("button", { name: "发送测试消息并订阅" })).toHaveCount(3);
    await sameUser.goto("/me");
    await sameUser.getByRole("button", { name: "取消已领取" }).click();
    await expect(sameUser.getByRole("button", { name: "标记已领取" })).toBeVisible();
    await sameUser.getByRole("button", { name: "开启截止提醒" }).click();
    await expect(sameUser.getByRole("button", { name: "关闭截止提醒" })).toHaveAttribute("aria-pressed", "true");

    await second.addCookies([await cookie("bookmark-user-b")]);
    const otherUser = await second.newPage();
    await otherUser.goto("/me");
    await expect(otherUser.getByText("已登录 · Fixture bookmark-user-b")).toBeVisible();
    await expect(otherUser.getByText("还没有收藏的福利。")).toBeVisible();
    await expect(otherUser.getByText("数据不足", { exact: true }).first()).toBeVisible();
    await expect(otherUser.getByRole("link", { name: "管理通知订阅" })).toBeVisible();
    await otherUser.goto("/p/e2e-fixture-benefit");
    await expect(otherUser.getByRole("button", { name: "收藏福利", exact: true })).toBeVisible();
    await expect(otherUser.getByRole("button", { name: "取消已领取" })).toHaveCount(0);
  } finally {
    await Promise.all([first.close(), second.close(), resumed.close()]);
  }
});
