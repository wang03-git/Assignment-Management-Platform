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
  await page.keyboard.press("Control+k");
  await page.getByLabel("搜索标题").fill("完成项目");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /完成项目方案/ })
    .click();
  await expect(page.getByLabel("标题")).toHaveValue("完成项目方案");
  await button("关闭").click();
  await button("新建日程").click();
  await page.getByLabel("标题").fill("部门例会");
  await page.getByLabel("提前提醒").selectOption("10");
  await button("保存").click();
  await expect(page.locator(".notice")).toContainText("部门例会");
  await expect(page.locator(".timed")).toContainText("部门例会");
  await expect(page.locator(".selected i")).toHaveCount(2);
  await button("新建日程").click();
  await page.getByLabel("标题").fill("重叠排程");
  await button("保存").click();
  const confirm = page.getByRole("dialog", { name: "操作确认" });
  await expect(confirm).toContainText("部门例会");
  await confirm.getByText("取消").click();
  await page.keyboard.press("Escape");
  await expect(confirm).toContainText("未保存");
  await confirm.getByText("取消").click();
  await expect(page.getByLabel("标题")).toHaveValue("重叠排程");
  await button("关闭").click();
  await confirm.getByRole("button", { name: "确定", exact: true }).click();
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

test("快速录入异常可修正，预览不写入", async ({ page }) => {
  await page.route("**/api/v1/ai/history", (route) =>
    route.fulfill({ json: { data: [] } }),
  );
  let result = "无法解析";
  await page.route("**/api/v1/ai/chat", (route) =>
    route.fulfill({
      contentType: "text/event-stream",
      body: "data: " + JSON.stringify({ delta: result, done: true }) + "\n\n",
    }),
  );
  const writes: string[] = [];
  await page.route("**/api/v1/ai/actions/confirm", (route) => {
    writes.push(route.request().url());
    return route.abort();
  });
  await page.goto(process.env.TEST_URL!);
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).first().click();
  await click("还没有账号？注册");
  await page.getByLabel("邮箱").fill(crypto.randomUUID() + "@example.org");
  await page.getByLabel("密码").fill(crypto.randomUUID());
  await click("创建账号");
  await page.getByLabel("快速录入").fill("写文档");
  await click("发送给 AI");
  await expect(page.getByLabel("助手模式")).toHaveValue("快速录入");
  await page.getByLabel("草稿标题").fill("校对文档");
  await page.getByLabel("录入类型").selectOption("支出");
  await page.getByLabel("金额（元）").fill("28");
  await click("预览草稿");
  await expect(page.locator(".assistant article")).toContainText("校对文档");
  await expect(page.locator(".assistant article")).toContainText("28.00 元");
  await click("取消");
  result = '结果：{"type":"任务","title":"提交报告",}。';
  await page.getByLabel("指令").fill("提交");
  await click("发送");
  await expect(page.locator(".assistant article")).toContainText("提交报告");
  expect(writes).toEqual([]);
});
