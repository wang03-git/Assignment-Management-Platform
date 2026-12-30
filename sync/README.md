# 在线需求文档同步

`amp-doc-sync` 是独立的 Cloudflare Worker。每分钟从 [Google Docs PRD](https://docs.google.com/document/d/1rAi0tuPhLzBU8Yd8OElfFYb6RcL_dOOdAbljJ2TJD0Q/edit) 读取 Markdown，单向同步至 `wang03-git/Assignment-Management-Platform` 的 `main` 分支。只接受 Cron 触发，没有公开 HTTP 写入入口。电脑关机或 Docker 停止不会影响云端定时器。

## 初次部署与授权

1. 确认在线 PRD 允许匿名查看和导出。正文和配图会发布到公开仓库，请勿在文档中写入密钥或私人资料。
2. 在 [GitHub 细粒度令牌设置](https://github.com/settings/personal-access-tokens/new) 中限定为本仓库，授予 Contents 读写权限。该令牌需要能够更新 `main`，无需管理权限。
3. 在仓库根目录进入同步目录，登录并部署。已部署时只需执行最后一行来添加或轮换令牌。按提示在终端内输入令牌，不要把它写入命令、应用的 `.env` 或 Git 文件。

```sh
cd sync
wrangler login
wrangler deploy
wrangler secret put GITHUB_TOKEN
```

## 检查运行情况

在 `sync/` 执行 `node --test worker.test.js` 运行离线测试。执行 `wrangler secret list` 检查密钥名称，执行 `wrangler tail --format pretty` 等待定时执行日志。

- `awaiting_token` 表示在线导出已解析，尚未授权写入 GitHub。
- `unchanged` 表示正文的 Git 对象 ID 相同且引用图片均在仓库内，本次未提交。
- `updated` 表示已更新分支，可在 [提交历史](https://github.com/wang03-git/Assignment-Management-Platform/commits/main/) 对照日志中的提交 ID。
- Google 导出失败、无效内容、图片解析失败、GitHub 授权异常或并发推送冲突都会中止当次更新。检查日志，必要时轮换令牌。下次执行重新读取分支，不会强制推送。

正文写入 `docs/requirements.md`。PNG、JPEG 和 WebP 图片按内容命名，写入 `docs/requirements-assets/`，相同图片只存一份，旧图片不自动删除。正文、缺失配图和根目录 README 更新日志通过一次 Git 提交发布。导出文本最多 1600 万字符，单图 Base64 最多 800 万字符，最多 32 张不同图片，分离后正文最多 300 万字节。

## 本地查看

本地 Git 工作区不会被云端直接改写。工作区干净时，在仓库根目录运行 `git pull --ff-only origin main` 获取最新镜像。请在 Google Docs 编辑需求，仓库镜像的独立修改会被下一次同步覆盖。
