import { test, expect } from "@playwright/test";
import { cents, period, modules } from "./src/records";
import { readFile } from "node:fs/promises";
test.use({ channel: "chrome" });
test("金额与跨年周期", () => {
  expect(cents("0.29")).toBe(29);
  expect(cents("123.4")).toBe(12340);
  for (const value of ["0", "0.009", "-1", "1e2"])
    expect(() => cents(value)).toThrow();
  const week = period("2027-01-01", "周复盘");
  expect(week("2026-12-28")).toBe(true);
  expect(week("2027-01-04")).toBe(false);
  expect(period("2026-12-31", "月复盘")("2027-01-01")).toBe(false);
});
test("七个模块、标签与备份", async ({ page }) => {
  test.setTimeout(150000);
  const url = process.env.TEST_URL;
  if (!url) throw Error("请指定测试地址");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true }).first();
  const dialog = page.getByRole("dialog");

  page.on("pageerror", (e) => console.error(e.message));
  await page.goto(url);
  await button("还没有账号？注册").click();
  await page
    .getByLabel("邮箱")
    .fill(process.env.TEST_EMAIL || crypto.randomUUID() + "@example.org");
  await page.getByLabel("密码").fill(crypto.randomUUID());
  if (process.env.TEST_INVITE)
    await page.getByLabel("邀请码").fill(process.env.TEST_INVITE);
  await button("创建账号").click();
  for (const name of [
    "项目管理",
    "学习成长",
    "健康管理",
    "生活记录",
    "财务管理",
    "资料知识库",
    "复盘总结",
  ]) {
    await page
      .locator("aside")
      .getByTitle(name, { exact: true })
      .click({ timeout: 15000 });
    await button("新建记录").click({ timeout: 12000 });
    await dialog.getByLabel("标题").fill("验证" + name);
    await dialog.getByLabel("工作", { exact: true }).check();
    if (name === "健康管理") await dialog.getByLabel("记录值").fill("35");
    if (name === "生活记录") await dialog.getByLabel("清单").fill("牛奶");
    if (name === "财务管理") {
      await dialog.getByLabel("记账分类").fill("餐饮");
      await dialog.getByLabel("金额").fill("0.29");
    }
    if (name === "资料知识库")
      await dialog.getByLabel("Markdown").fill("## 预览验证");
    if (name === "复盘总结") {
      await button("插入周期总结与模板").click();
      await expect(dialog.getByLabel("备注")).toHaveValue(
        /学习 30 分钟，运动 1 次。.*\n收入 0.00，支出 0.29/,
      );
    }
    await button("保存").click();
    await expect(page.locator(".records").last()).toContainText("验证" + name, {
      timeout: 10000,
    });
    if (name === "资料知识库" || name === "项目管理") {
      await button("全局搜索").click();
      await page.getByLabel("搜索标题").fill("验证" + name);
      await dialog.getByText("验证" + name).click();
      await expect(dialog.getByLabel("标题")).toHaveValue("验证" + name);
      await button("关闭").click();
    }
    if (name === "资料知识库") {
      await button("☆ 添加星标").click();
      await expect(button("★ 取消星标")).toBeVisible();
      await button("工作台").click();
      await button("网页收藏").click();
      await expect(dialog.locator('select[name="kind"]')).toHaveValue("书签");
      await button("关闭").click();
      await button("★ 星标收藏").click();
      await button("★ 取消星标").click();
      await expect(page.locator(".records article")).toHaveCount(0);
      await button("全部资料").click();
      await expect(button("☆ 添加星标")).toBeVisible();
    }
    if (name === "生活记录") {
      await page.getByLabel("牛奶").click();
      await expect(page.getByLabel("牛奶")).toBeChecked();
    }
    if (name === "财务管理") {
      const csv = page.waitForEvent("download");
      await button("导出本月 CSV").click();
      const file = await (await csv).path();
      await page.getByLabel("导入 CSV").setInputFiles(file);
      await page
        .getByRole("dialog", { name: "操作确认" })
        .getByRole("button", { name: "确定", exact: true })
        .click();
      await expect(page.locator(".records article")).toHaveCount(2, {
        timeout: 10000,
      });
      await page
        .locator(".records article")
        .filter({ hasNotText: "#工作" })
        .getByText("删除")
        .click();
      await page
        .getByRole("dialog", { name: "操作确认" })
        .getByRole("button", { name: "确定", exact: true })
        .click();
      await expect(page.locator(".records article")).toHaveCount(1);
    }
    await page.setViewportSize({ width: 390, height: 850 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
      name,
    ).toBe(390);
    await page.setViewportSize({ width: 1360, height: 850 });
  }
  await page.locator("aside").getByTitle("工作", { exact: true }).click();
  await expect(page.locator(".module article")).toHaveCount(7, {
    timeout: 15000,
  });
  await button("设置").click();
  const file = page.waitForEvent("download", { timeout: 45000 });
  await button("导出 JSON 备份").click();
  const data = JSON.parse(await readFile(await (await file).path(), "utf8"));
  for (const key of modules) expect(data[key].length).toBeGreaterThan(0);
  expect(data.finance.length).toBe(2);
  expect(data.me.password_hash).toBeUndefined();
});
