import { test, expect } from "@playwright/test";
test.use({ channel: "chrome" });
test("注册、任务完成、刷新、日程和月历", async ({ page }) => {
  const url = process.env.TEST_URL;
  if (!url) throw Error("请指定使用独立测试数据库的 TEST_URL");
  const email = process.env.TEST_EMAIL || "desk" + Date.now() + "@example.org";
  const password = crypto.randomUUID();
  await page.goto(url);
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true }).first();
  await button("还没有账号？注册").click();
  await page.getByLabel("昵称").fill("小丽");
  await page.getByLabel("邮箱").fill(email);
  await page.getByLabel("密码").fill(password);
  if (process.env.TEST_INVITE)
    await page.getByLabel("邀请码").fill(process.env.TEST_INVITE);
  await button("创建账号").click();
  await button("新建任务").click();
  await page.getByLabel("标题").fill("完成项目方案");
  await button("保存").click();
  await button("切换完成 完成项目方案").click();
  await expect(page.locator(".progress-ring")).toContainText("100%");
  await page.reload();
  await expect(page.locator(".done")).toContainText("完成项目方案");
  await button("新建日程").click();
  await page.getByLabel("标题").fill("部门例会");
  await page.getByLabel("提前提醒").selectOption("10");
  await button("保存").click();
  await expect(page.locator(".notice")).toContainText("部门例会");
  await expect(page.locator(".timed")).toContainText("部门例会");
  await expect(page.locator(".selected i")).toHaveCount(2);
  await button("新建日程").click();
  await page.getByLabel("标题").fill("重叠排程");
  const prompt = page.waitForEvent("dialog");
  const save = button("保存").click();
  const conflict = await prompt;
  await conflict.dismiss();
  await save;
  expect(conflict.message()).toContain("部门例会");
  await button("关闭").click();
  await expect(page.locator(".timed")).toHaveCount(1);
  for (const width of [1360, 800, 390]) {
    await page.setViewportSize({ width, height: 880 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
    await page.screenshot({
      path: test.info().outputPath(width + ".png"),
      fullPage: true,
    });
  }
  await button("下个月").click();
  await expect(page.locator(".timed")).toHaveCount(0);
  await button("回到今天").click();
  await expect(page.locator(".timed")).toHaveCount(1);
  await button("日历").click();
  await button("周视图").click();
  await expect(page.locator(".timed")).toHaveCount(1);
  const file = page.waitForEvent("download");
  await button("导出 .ics").click();
  expect((await file).suggestedFilename()).toBe("workbench.ics");
  await button("工作台").click();
  await page.locator(".notice").click();
  await expect(page.getByRole("dialog")).toContainText("编辑日程");
  await button("关闭").click();
  await button("设置").click();
  await button("退出登录").click();
  await page.getByLabel("邮箱").fill(email);
  await page.getByLabel("密码").fill(password);
  await button("登录").click();
  await expect(page.locator(".timed")).toHaveCount(1);
});
