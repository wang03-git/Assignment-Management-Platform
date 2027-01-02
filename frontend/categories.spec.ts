import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const mobile = process.env.MOBILE_WEBKIT === "1";
test.use(
  mobile
    ? {
        browserName: "webkit",
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
      }
    : { channel: "chrome" },
);
test("分类卡片打开专用表单，保存后可重新编辑", async ({ page }) => {
  test.setTimeout(180000);
  page.setDefaultTimeout(12000);
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true }).first();
  const dialog = page.getByRole("dialog");
  await page.goto(process.env.TEST_URL!);
  await button("还没有账号？注册").click();
  await page
    .getByLabel("邮箱")
    .fill(process.env.TEST_EMAIL || crypto.randomUUID() + "@example.org");
  await page.getByLabel("密码").fill(crypto.randomUUID());
  if (process.env.TEST_INVITE)
    await page.getByLabel("邀请码").fill(process.env.TEST_INVITE);
  await button("创建账号").click();
  const cases = [
    ["工作规划", "projects", "项目组", "工作组"],
    ["学习成长", "learning", "目标分钟", "120"],
    ["健康管理", "health_logs", "记录值", "45"],
    ["生活事务", "life", "清单", "洗衣"],
    ["财务管理", "finance", "记账分类", "餐饮"],
    ["长期目标", "projects", "目标周期", "年度"],
  ];
  for (const [name, endpoint, field, value] of cases) {
    const card = page.locator(".cats button").filter({ hasText: name });
    await card.click();
    await expect(page.locator(".module h2").first()).toContainText(name);
    await page.locator(".module button.primary").first().click();
    await expect(
      dialog.getByLabel("所属分类").locator("option:checked"),
    ).toHaveText(name);
    await dialog.getByLabel("标题").fill("验收" + name);
    await dialog.getByLabel(field).fill(value);
    if (name === "健康管理") {
      await dialog.locator("select[name=kind]").selectOption("睡眠");
      await expect(dialog.getByLabel("消耗")).toHaveCount(0);
      await dialog.getByLabel("睡眠质量").fill("4");
    }
    if (name === "财务管理") await dialog.getByLabel("金额").fill("99.88");
    if (name === "长期目标")
      await dialog.getByLabel("里程碑").fill("[x] 报名\n完成考试");
    const written = page.waitForResponse(
      (r) =>
        r.request().method() === "POST" && r.url().endsWith("/" + endpoint),
    );
    await button("保存").click();
    expect((await written).ok()).toBeTruthy();
    const record = page
      .locator(".records article")
      .filter({ hasText: "验收" + name });
    await expect(record).toBeVisible({ timeout: 12000 });
    if (name === "长期目标") {
      await expect(record).toContainText("50%");
      await expect(page.locator(".records").last()).not.toContainText(
        "验收工作规划",
      );
    }
    await record.getByRole("button", { name: "编辑" }).click();
    await expect(dialog.getByLabel(field)).toHaveValue(value);
    await dialog.getByLabel("标题").fill("更新" + name);
    await button("保存").click();
    await expect(page.locator(".records").last()).toContainText("更新" + name, {
      timeout: 12000,
    });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(page.viewportSize()!.width);
    await button("工作台").click();
  }
  await page.locator(".cats button").filter({ hasText: "工作规划" }).click();
  await expect(page.locator(".records").last()).toContainText("更新工作规划");
  await expect(page.locator(".records").last()).not.toContainText(
    "更新长期目标",
  );
  await button("分类任务").click();
  await expect(page.locator(".list h2")).toHaveText("任务管理");
  await expect(
    page
      .locator(".list")
      .getByRole("combobox", { name: "分类", exact: true })
      .locator("option:checked"),
  ).toHaveText("工作规划");
  await button("分类").click();
  await button("新建分类").click();
  await dialog.getByLabel("名称").fill("旅行计划");
  await button("保存").click();
  await expect(page.locator(".list")).toContainText("旅行计划", {
    timeout: 12000,
  });
  await button("工作台").click();
  await page.locator(".cats button").filter({ hasText: "旅行计划" }).click();
  await dialog.getByRole("button", { name: "生活记录" }).click();
  await button("新建记录").click();
  await expect(
    dialog.locator("select[name=category_id] option:checked"),
  ).toHaveText("旅行计划");
  await expect(dialog.getByLabel("清单")).toBeVisible();
});

test("三套主题的正文对比度", async ({ page }) => {
  test.skip(!process.env.AUDIT_THEMES);
  test.setTimeout(300000);
  page.setDefaultTimeout(7000);
  await page.goto(process.env.TEST_URL!);
  const btn = (name: string) =>
    page.getByRole("button", { name, exact: true }).first();
  await btn("还没有账号？注册").click();
  await page
    .getByLabel("邮箱")
    .fill(process.env.TEST_EMAIL || crypto.randomUUID() + "@example.org");
  await page.getByLabel("密码").fill(crypto.randomUUID());
  if (process.env.TEST_INVITE)
    await page.getByLabel("邀请码").fill(process.env.TEST_INVITE);
  await btn("创建账号").click();
  await page.locator(".cats").waitFor();
  const failures = new Set<string>();
  async function scan(label: string) {
    for (const theme of ["", "sea", "dark"]) {
      await page.evaluate(
        (t) => (document.documentElement.dataset.theme = t),
        theme,
      );
      await page.evaluate(async () => {
        await Promise.allSettled(
          document
            .getAnimations()
            .filter((animation) => animation instanceof CSSTransition)
            .map((animation) => animation.finished),
        );
      });
      const results = await new AxeBuilder({ page })
        .withRules(["color-contrast"])
        .analyze();
      for (const issue of results.violations)
        for (const node of issue.nodes)
          failures.add(
            [
              theme || "pink",
              label,
              node.target.join(),
              node.any[0]?.message,
            ].join(" "),
          );
    }
  }
  await btn("新建任务").click();
  await page.getByLabel("标题").fill("对比度测试");
  await page
    .locator("dialog select[name=category_id]")
    .selectOption({ label: "健康管理" });
  await btn("保存").click();
  await page.locator(".badge").first().waitFor();
  for (const name of [
    "工作台",
    "任务管理",
    "日程日历",
    "项目管理",
    "学习成长",
    "健康管理",
    "生活记录",
    "财务管理",
    "资料知识库",
    "复盘总结",
    "AI 助手",
  ]) {
    await page.locator("aside").getByTitle(name, { exact: true }).click();
    if (name !== "AI 助手" && (await page.locator(".module").count()))
      await page.locator(".module .primary:enabled").first().waitFor();
    await scan(name);
    if (name === "任务管理") {
      await btn("看板").click();
      await scan("看板");
    }
    if (name !== "AI 助手" && (await page.locator(".module").count())) {
      await btn("新建记录").click();
      await scan(name + "编辑");
      await btn("关闭").click();
    }
    if (name === "AI 助手") await btn("关闭").click();
  }
  await btn("工作台").click();
  for (const action of ["新建任务", "新建日程", "随手笔记", "设置提醒"]) {
    await btn(action).click();
    await scan(action);
    await btn("关闭").click();
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await scan("手机工作台");
  await btn("设置").click();
  await scan("设置");
  console.log([...failures].join("\n"));
  expect(failures.size).toBe(0);
});
