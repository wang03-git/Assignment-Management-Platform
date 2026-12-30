# 需求文档实时同步 Worker（`amp-doc-sync`）

参考 `wang03-git/Cooking-Menu/sync/` 的模式，使用 Cloudflare Worker Cron Trigger 每分钟将在线 [Google Docs PRD](https://docs.google.com/document/d/1rAi0tuPhLzBU8Yd8OElfFYb6RcL_dOOdAbljJ2TJD0Q/edit) 同步到仓库 `docs/requirements.md`，并自动把内嵌图片提取到 `docs/requirements-assets/`。

## 部署步骤

1. 在 Google Docs 中打开需求文档，将共享权限设为「知道链接的任何人可查看」（因为 `export?format=md` 端点需要无登录读取权限）。
2. 在 GitHub 生成一个 Fine-grained Personal Access Token，仅授予 `wang03-git/Assignment-Management-Platform` 的 `Contents: Read and write` 权限。
3. 在 `sync/` 目录执行：

```bash
wrangler login
wrangler secret put GITHUB_TOKEN
wrangler deploy
```

部署完成后，Worker 会按 `* * * * *`（每分钟）自动检查并同步。也可以直接访问部署后的 Worker URL 手动触发一次同步检查。
