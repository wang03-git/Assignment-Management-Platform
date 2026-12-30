# Assignment Management Platform（个人管理工作台）开发约定

每次完成项目改动时，在同一次提交中更新根目录的 `README.md`。功能、修复、配置和文档调整都要记录。

- 在「更新日志」顶部新增一条，写明日期、具体改动和对使用者的影响。同日多次改动分别记录，保留历史条目。
- 如果操作步骤、配置或限制发生变化，同步修订 `README.md` 对应章节。
- 提交前核对本次差异和日志。仅记录实际完成的验证和部署，避免写入密钥、密码、令牌或私人分享链接。
- 核心需求变更优先同步更新 [需求文档](docs/requirements.md)（对应在线 [Google Docs PRD](https://docs.google.com/document/d/1rAi0tuPhLzBU8Yd8OElfFYb6RcL_dOOdAbljJ2TJD0Q/edit)）。
- 本项目主要后端语言为 **Python**，前端选型为 **方案 A（React 18 + Vite + TypeScript + Tailwind CSS + vite-plugin-pwa）**，生产目标为 **Cloudflare 免费层（Workers + D1 + R2 + Cron Triggers）**，并预留 **多账号注册** 与 **iOS 原生 App（Capacitor）** 演进。所有改动需注意 Cloudflare 免费版 `10ms CPU` 与 D1 每日读写额度限制。
