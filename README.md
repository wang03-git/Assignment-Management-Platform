# Assignment Management Platform · 个人管理工作台

面向个人与小家庭的「工作·学习·生活·成长」一体化效率工作台。Web + PWA 先行，计划部署于 **Cloudflare 免费层**，后续平滑封装部署至 **iOS 原生 App**。

**[V1.1 需求文档（仓库镜像）](docs/requirements.md)** · **[Google Docs 在线 PRD](https://docs.google.com/document/d/1rAi0tuPhLzBU8Yd8OElfFYb6RcL_dOOdAbljJ2TJD0Q/edit)** · [技术选型](#技术选型与架构) · [文档同步](#需求文档与实时同步) · [开发阶段](#开发阶段规划) · [更新日志](#更新日志)

## 参考界面

![个人管理工作台参考设计稿](docs/requirements-assets/reference-dashboard.jpg)

## 核心功能模块

- **工作台（Dashboard）**：动态问候语、公历与**中国农历**日期、4 项任务 KPI、今日时间安排时间轴、任务分类 Tab、月历排程（含日程圆点）、6 大分类入口、本周完成率环形图、重要提醒与 6 个底部快捷入口。
- **P0 核心模块**：任务管理、日程日历、分类与「我的标签」、站内/Web Push/可选 Bark 提醒通知、多账号注册与数据隔离（`user_id`）。
- **P1 扩展模块**：项目管理、学习成长、健康管理、生活记录、财务管理（整数分存储 + 预算预警）、资料知识库（Markdown）、复盘总结与全量备份导出。
- **P2 AI 助手**：自然语言解析新建任务/日程（需二次确认）、自动生成工作周报与复盘草稿、知识库 RAG 问答。

## 技术选型与架构

- **后端主语言**：`Python 3.12` + `FastAPI`（运行于 Cloudflare Python Workers；本地开发使用 FastAPI + SQLite）。
- **前端与 PWA（方案 A）**：`React 18` + `Vite` + `TypeScript` + `Tailwind CSS` + `vite-plugin-pwa`。静态页面通过 Cloudflare Pages / Workers Assets 分发（不消耗 Worker CPU 额度），并支持通过 **Capacitor iOS** 封装为原生 iOS App。
- **数据库与存储**：`Cloudflare D1`（Serverless SQLite，免费 500 万读/10 万写/天、5 GB）+ `Cloudflare R2`（免费 10 GB 对象存储，零流量费）。
- **定时提醒**：`Cloudflare Cron Triggers` + Web Push（VAPID）+ 可选 Bark iOS 推送。
- **免费实用 AI 接口**：默认推荐 **Cloudflare Workers AI**（免费 10,000 Neurons/天，内网直连），搭配 **Google Gemini API 免费层（Gemini Flash）** 作为长文本/高质量兜底；接口层保持 OpenAI 协议兼容。
- **账号模式**：支持多账号注册（可通过 `ALLOW_REGISTRATION` 与可选 `INVITE_CODE` 控制），所有查询强制按 `user_id` 隔离。

## 目录规划

```text
Assignment-Management-Platform/
├── docs/
│   ├── requirements.md          # 由 Google Docs 同步的需求文档（PRD V1.1）
│   └── requirements-assets/     # 文档内嵌图片资源
├── sync/                        # Google Docs → GitHub 实时同步 Worker（参考 Cooking-Menu）
├── backend/                     # （待 Phase 0 创建）Python FastAPI 后端
├── frontend/                    # （待 Phase 0 创建）React + Vite + Tailwind PWA 前端
├── .env.example                 # 环境变量模板（严禁提交真实密钥）
├── AGENTS.md                    # 开发与提交流程约定（对齐 Cooking-Menu）
└── README.md                    # 本说明与更新日志
```

## 需求文档与实时同步

本项目沿用 `wang03-git/Cooking-Menu` 的文档同步模式，通过 `sync/` 目录下的独立 Cloudflare Worker（Cron Trigger `* * * * *` 每分钟检查一次），自动拉取在线 Google Doc 导出的 Markdown，分离内嵌图片至 `docs/requirements-assets/`，并提交更新至 `docs/requirements.md`。

详细部署步骤见 [sync/README.md](sync/README.md)。

> **提示**：使用本仓库的在线同步 Worker 前，请将 Google Doc 设为「知道链接的任何人可查看」，或在同步 Worker 中接入 Google OAuth 凭据，并在 Cloudflare Secrets 中配置 `GITHUB_TOKEN`。

## 开发阶段规划

1. **Phase 0**：搭建 Monorepo 脚手架（`backend/`、`frontend/`、`wrangler.jsonc`、`tokens.css`、基础测试）。
2. **Phase 1**：多账号认证、分类/标签、任务/日程/提醒、农历服务与参考图样式的工作台首页。
3. **Phase 2**：项目管理、学习成长、健康管理、生活记录、财务管理、资料知识库与复盘总结。
4. **Phase 3**：PWA 离线缓存与写队列、Web Push / Bark 推送、iOS Safari 体验适配。
5. **Phase 4**：AI 助手（Workers AI + Gemini 免费层）、自然语言确认卡片、周报生成与知识库 RAG。
6. **Phase 5**：使用 Capacitor 封装 iOS 原生 App（APNs、Face ID、WidgetKit 规划）。

## 更新日志

每次完成改动时，同步更新使用说明和本节。最新记录排在最前。

### 2026-12-30 · 初始化仓库与 V1.1 需求文档

- 创建公开仓库 `wang03-git/Assignment-Management-Platform`，并初始化 `README.md`、`AGENTS.md`（约定对齐 `Cooking-Menu`）、`.gitignore`、`.env.example`。
- 从在线 Google Docs 导出 V1.1 需求文档至 `docs/requirements.md`，并将参考设计稿分离保存至 `docs/requirements-assets/reference-dashboard.jpg`（正文体积由 526 KB 精简至 40 KB）。
- 确定前端采用方案 A（React + Vite + Tailwind PWA），目标部署于 Cloudflare 免费层，预留多账号注册与 iOS 原生 App 演进路径。
- 添加 `sync/` 实时文档同步 Worker 模板（每分钟检查更新并分离图片资源）。当前仅完成仓库与文档初始化，尚未创建应用代码或部署 Cloudflare 服务。
