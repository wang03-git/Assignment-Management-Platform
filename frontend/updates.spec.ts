import { test, expect } from "@playwright/test";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";

test.use({ channel: "chrome", viewport: { width: 390, height: 844 } });
test("真实 Service Worker 跨版本更新、断网检查和编辑保护", async ({
  page,
  context,
}) => {
  test.skip(!process.env.OLD_BUILD, "需要两份不同版本的生产构建");
  test.setTimeout(60000);
  let dir = process.env.OLD_BUILD!;
  const types: Record<string, string> = {
    ".js": "text/javascript",
    ".html": "text/html",
    ".json": "application/json",
    ".css": "text/css",
    ".webmanifest": "application/manifest+json",
    ".png": "image/png",
    ".svg": "image/svg+xml",
  };
  const server = createServer(async (req, res) => {
    const path = new URL(req.url!, "http://localhost").pathname;
    if (path.startsWith("/api/")) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end('{"error":{"message":""}}');
      return;
    }
    const file = path === "/" ? "/index.html" : path;
    try {
      const data = await readFile(dir + file);
      res.writeHead(200, {
        "Content-Type": types[extname(file)] || "application/octet-stream",
        "Cache-Control": "no-store",
      });
      res.end(data);
    } catch {
      res.writeHead(404);
      res.end();
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const address = server.address();
    if (!address || typeof address === "string") throw Error();
    const url = "http://127.0.0.1:" + address.port;
    const a = JSON.parse(await readFile(dir + "/version.json", "utf8")).version;
    const b = JSON.parse(await readFile("dist/version.json", "utf8")).version;
    expect(a).not.toEqual(b);
    await page.goto(url);
    await expect(page.locator(".updates")).toContainText(a);
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    const check = page.getByRole("button", { name: "检查更新" });
    await check.click();
    await expect(page.locator(".updates")).toContainText("已是最新版本");
    await page.getByText("更新日志", { exact: true }).click();
    await expect(page.locator(".updates ul").first()).toBeVisible();
    await context.setOffline(true);
    await check.click();
    await expect(page.locator(".updates")).toContainText("当前离线");
    await page.getByLabel("邮箱").fill("draft@example.org");
    dir = "dist";
    await context.setOffline(false);
    await expect(page.getByRole("button", { name: "立即更新" })).toBeVisible({
      timeout: 15000,
    });
    await expect(page.getByLabel("邮箱")).toHaveValue("draft@example.org");
    await page.getByLabel("邮箱").fill("");
    await page.getByRole("heading").click();
    await expect(page.locator(".updates")).toContainText(b, { timeout: 12000 });
    await check.click();
    await expect(page.locator(".updates")).toContainText("已是最新版本");
  } finally {
    server.close();
  }
});
