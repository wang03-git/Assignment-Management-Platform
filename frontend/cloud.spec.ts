import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
test.use({ channel: "chrome" });
test("离线重放、附件和 AI 确认", async ({ page, context }) => {
  test.skip(!process.env.TEST_INVITE, "仅使用隔离的云端测试账号");
  test.setTimeout(300000);
  page.setDefaultTimeout(30000);
  const btn = (name: string) =>
    page.getByRole("button", { name, exact: true }).first();
  const dialog = page.getByRole("dialog");
  page.on("pageerror", (e) => console.error(e.message));
  page.on("response", (r) => {
    if (r.status() >= 400) console.log(r.status(), new URL(r.url()).pathname);
  });

  await page.goto(process.env.TEST_URL!);
  await btn("还没有账号？注册").click();
  await page.getByLabel("邮箱").fill(process.env.TEST_EMAIL!);
  await page.getByLabel("密码").fill(crypto.randomUUID());
  await page.getByLabel("邀请码").fill(process.env.TEST_INVITE!);
  await btn("创建账号").click();
  async function task(title: string) {
    await btn("新建任务").click();
    await dialog.getByLabel("标题").fill(title);
    await btn("保存").click();
    await expect(page.locator(".desk")).toContainText(title, {
      timeout: 12000,
    });
  }
  await task("断网前");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await context.setOffline(true);
  await btn("切换完成 断网前").click();
  await expect(page.locator(".done").first()).toContainText("断网前");
  await task("离线录入");
  await page.reload();
  await page.locator(".desk").waitFor({ timeout: 30000 });
  await expect(page.locator(".desk")).toContainText("离线录入");
  const saved = page.waitForResponse(
    (r) =>
      r.url().endsWith("/tasks") && r.request().method() === "POST" && r.ok(),
  );
  await context.setOffline(false);
  await saved;
  await page.reload();
  await page.locator(".desk").waitFor({ timeout: 30000 });
  await expect(page.locator(".done").first()).toContainText("断网前");
  await expect(page.locator(".desk")).toContainText("离线录入");
  const taskList = page
    .locator("aside")
    .getByTitle("任务管理", { exact: true });
  await taskList.click();
  await expect(btn("切换完成 离线录入")).toBeVisible();
  await btn("工作台").click();
  let release!: () => void;
  const hold = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(
    "**/api/v1/tasks?*",
    async (route) => {
      await hold;
      await route.continue();
    },
    { times: 1 },
  );
  const fresh = page.waitForResponse(
    (r) => r.url().includes("/api/v1/tasks?") && r.ok(),
  );
  await taskList.click();
  await expect(btn("切换完成 离线录入")).toBeVisible();
  release();
  await fresh;
  console.log("offline and cache preview OK");
  await btn("资料知识库").click();
  await btn("新建记录").click();
  await dialog.getByLabel("标题").fill("测试读书会");
  const longNote = "其他内容".repeat(1200) + "本周的读书会地点是榕树厅。";
  await dialog.getByLabel("文件夹路径").fill("课程/文学");
  await dialog.getByLabel("Markdown").fill(longNote);
  await expect(dialog.getByRole("status")).toContainText("草稿已同步到云端", {
    timeout: 15000,
  });
  await btn("关闭").click();
  await page.evaluate(() =>
    Object.keys(localStorage)
      .filter((k) => k.startsWith("draft:kb:"))
      .forEach((k) => localStorage.removeItem(k)),
  );
  await btn("新建记录").click();
  await btn("确定").click();
  await expect(dialog.getByLabel("标题")).toHaveValue("测试读书会");
  await expect(dialog.getByLabel("文件夹路径")).toHaveValue("课程/文学");
  await expect(dialog.getByLabel("Markdown")).toHaveValue(longNote);
  await btn("保存").click();
  await btn("打开文件夹 课程").click();
  await btn("打开文件夹 课程/文学").click();
  await expect(page.getByLabel("文件夹", { exact: true })).toHaveValue(
    "课程/文学",
  );
  await btn("上一级").click();
  await btn("编辑").click();
  await page.getByLabel("上传附件").setInputFiles("public/icon-192.png");
  const download = page.waitForEvent("download");
  await page.getByText("下载 icon-192.png").click();
  expect(await readFile(await (await download).path())).toEqual(
    await readFile("public/icon-192.png"),
  );
  await btn("删除附件").click();
  await page
    .getByRole("dialog", { name: "操作确认" })
    .getByRole("button", { name: "确定", exact: true })
    .click();
  await expect(btn("删除附件")).toHaveCount(0);
  await btn("关闭").click();
  console.log("files OK");
  await btn("设置").click();
  await page.getByLabel("上传头像").setInputFiles("public/icon-192.png");
  await expect(page.getByAltText("头像")).toBeVisible({ timeout: 30000 });
  const backup = page.waitForEvent("download", { timeout: 60000 });
  await btn("导出 JSON 备份").click();
  const exported = JSON.parse(
    await readFile(await (await backup).path(), "utf8"),
  );
  expect(exported.files).toHaveLength(1);
  expect(exported.files[0].content).toBe(
    "data:image/png;base64," +
      (await readFile("public/icon-192.png")).toString("base64"),
  );
  await btn("删除附件").click();
  await page
    .getByRole("dialog", { name: "操作确认" })
    .getByRole("button", { name: "确定", exact: true })
    .click();
  await expect(btn("删除附件")).toHaveCount(0);
  await btn("关闭").click();
  console.log("avatar and backup OK");
  await btn("AI 助手").click();
  const mode = page.getByLabel("助手模式");
  await mode.selectOption("快速录入");
  const input = page.getByLabel("指令");
  await input.fill("记一笔午餐支出 12.50 元，分类餐饮");
  let writes = 0;
  page.on("request", (r) => {
    if (r.url().endsWith("/actions/confirm")) writes++;
  });
  await btn("发送").click();
  await expect(btn("确认创建")).toBeVisible({ timeout: 60000 });
  expect(writes).toBe(0);
  await expect(dialog).toContainText("12.50");
  await btn("确认创建").click();
  await expect(dialog).toHaveCount(0, { timeout: 10000 });
  expect(writes).toBe(1);
  await btn("财务管理").click();
  await expect(page.locator(".records")).toContainText("12.50", {
    timeout: 10000,
  });
  console.log("AI confirm OK");
  await btn("AI 助手").click();
  await mode.selectOption("资料问答");
  await input.fill("读书会地点在哪里？");
  await btn("发送").click();
  await expect(dialog.locator("p.whitespace-pre-wrap")).toContainText(
    "榕树厅",
    { timeout: 60000 },
  );
  await expect(dialog).toContainText("[1] 测试读书会");
  await expect(mode).toBeEnabled({ timeout: 60000 });
  await mode.selectOption("工作周报");
  await input.fill("用三句话总结，保留任务原名");
  await btn("生成草稿").click();
  await expect(btn("确认保存到复盘")).toBeVisible({ timeout: 60000 });
  console.log(
    "report source",
    (await dialog.getByRole("alert").count()) ? "template" : "stream",
  );
  await expect(page.getByLabel("报告草稿")).toHaveValue(/断网前/);
  await btn("确认保存到复盘").click();
  await expect(dialog).toHaveCount(0);
  await btn("复盘总结").click();
  await expect(page.locator(".records")).toContainText("断网前");
  console.log("weekly report OK");
  await btn("工作台").click();
  let created = 0;
  page.on("request", (r) => {
    if (r.url().endsWith("/api/v1/kb") && r.method() === "POST") created++;
  });
  await btn("资料上传").click();
  await dialog.locator("[data-capture]").waitFor();
  await btn("关闭").click();
  expect(created).toBe(0);
  await btn("图片摘录").click();
  await dialog.locator("[data-capture]").setInputFiles("public/icon-192.png");
  await expect(dialog.getByLabel("标题")).toHaveValue("icon-192.png");
  await btn("保存").click();
  const item = page
    .locator(".records article")
    .filter({ hasText: "icon-192.png" });
  await item.getByText("☆ 添加星标").click();
  await item.getByText("★ 取消星标").waitFor();
  await page.reload();
  await btn("资料知识库").click();
  await btn("★ 星标收藏").click();
  await item.getByText("★ 取消星标").waitFor();
  await item.getByText("编辑").click();
  await btn("删除附件").click();
  await btn("确定").click();
  await expect(btn("删除附件")).toHaveCount(0);
  await btn("关闭").click();
  expect(created).toBe(1);
  console.log("quick capture and persisted star OK");
});
