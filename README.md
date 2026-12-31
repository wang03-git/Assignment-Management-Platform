# Assignment Management Platform · 个人管理工作台

面向个人与小家庭的「工作·学习·生活·成长」一体化效率工作台。Web + PWA 先行，已部署至 **Cloudflare Pages + Workers + D1**，后续平滑封装部署至 **iOS 原生 App**。

**[V1.1 需求文档（仓库镜像）](docs/requirements.md)** · **[Google Docs 在线 PRD](https://docs.google.com/document/d/1rAi0tuPhLzBU8Yd8OElfFYb6RcL_dOOdAbljJ2TJD0Q/edit)** · [技术选型](#技术选型与架构) · [文档同步](#需求文档与实时同步) · [开发阶段](#开发阶段规划) · [更新日志](#更新日志)

## [打开云端工作台](https://assignment-management-platform.pages.dev/)

使用迁移前的邮箱和密码重新登录。新账号注册需要邀请码。迁移只复制一次账号、分类、标签和业务记录，原有登录会话不会迁移。云端使用 D1，Docker 使用独立的 SQLite 数据卷，后续修改不会互相同步。关闭本机 Docker 不影响云端使用。

## 参考界面

![个人管理工作台参考设计稿](docs/requirements-assets/reference-dashboard.jpg)

## 本地运行

日常使用请打开上方云端工作台。以下步骤供开发调试使用。使用 Python 3.12、uv、Node.js 24 和 npm。两个终端均从仓库根目录开始。

**终端一 · 后端**

```sh
cd backend
uv sync --frozen
uv run alembic upgrade head
uv run uvicorn main:app --port 8011
```

**终端二 · 前端**

```sh
cd frontend
npm ci
npm run dev -- --port 5173
```

打开 [本地工作台](http://localhost:5173)，点击「还没有账号？注册」。新账号会得到默认分类和标签，任务和日程由你自己添加。开发服务器将同源 `/api` 转发到后端。另见 [健康检查](http://127.0.0.1:8011/api/v1/health) 和 [API 文档](http://127.0.0.1:8011/docs)。

- 本地默认保存至 `backend/dev.db`。可复制根目录 `.env.example` 为 `.env`，按需设置 `DATABASE_URL`、`ALLOW_REGISTRATION`、`INVITE_CODE`。默认开放注册。未设置至少 32 字符的独立随机 `JWT_SECRET_KEY` 时，单进程开发服务使用临时签名密钥。访问令牌有效期 15 分钟，刷新会话最长 30 天。
### Docker Compose 启动

在仓库根目录执行以下命令。使用 Docker Desktop 或其他已启动的 Docker 引擎时可跳过 Colima 命令。首次使用 Colima 时，下面的命令让工作台虚拟机只读挂载前后端目录。

```sh
colima start --profile workbench --cpu 2 --memory 3 --disk 25 --mount "$PWD/backend" --mount "$PWD/frontend"
docker compose up -d --wait
docker compose ps
```

- 默认地址为 `http://127.0.0.1:5173`。与本地 Vite 并行运行时，在根目录未纳入 Git 的 `.env` 中设置 `FRONTEND_PORT=5175`，重新执行启动命令后打开 [Docker 工作台](http://127.0.0.1:5175)。两个版本使用不同的 SQLite 数据库，账号和数据各自独立。
- 前端健康检查通过 Vite 代理请求后端的 `/api/v1/health`。启动失败时用 `docker compose logs --tail 50` 检查。首次启动会下载镜像及依赖，需要联网。
- `docker compose stop` 可停止服务。使用 Colima 时可再执行 `colima stop --profile workbench`。重启电脑后执行 `colima start --profile workbench` 和 `docker compose up -d --wait`。请保留名为 `data` 的 Compose 数据卷，`docker compose down -v` 会删除容器版数据库。

### 工作台使用

- 按 **N** 或点击「新建任务」。任务按截止日和排程覆盖日显示，同日仅计一次。待安排统计未完成、未取消且无截止或排程时间的任务。周完成率按所选日期所在周的任务去重计算。点击日期查看当日安排，点击月份标题回到今天。
- 「任务管理」可切换列表与看板、搜索筛选、批量完成、编辑子任务和恢复回收站记录。标签和分类筛选可在任务、日程、笔记和提醒列表间保留。有引用的分类和标签需要先解除关联才能删除。
- 「日程日历」提供月、周、日视图。桌面端可拖动任务到月历，确认后排入 09:00–10:00。也可以在任务里指定起止时间。创建重复日程会生成 2–52 条独立记录，可逐条编辑。工作日指周一至周五，按月重复时跳过无对应日期的月份。冲突提示仅对照当前所选日已加载的时间轴。导出 `.ics` 包含当前账号的日程和已排程任务。
- 可新建独立提醒，或在任务和日程中设置提前 10 分钟、30 分钟或 1 天提醒。关联提醒跟随开始时间，没有开始时间时使用截止时间。点击关联提醒打开原记录。打开页面时，铃铛根据已加载的到期未读提醒显示红点。当前仅支持站内提醒。
- 「项目管理」可关联任务、日程、笔记和资料，显示已完成任务占比，支持里程碑和归档。「学习成长」按课程汇总累计分钟，统计本周、本月时长。「健康管理」按类型、习惯名称和单位展示近 7 或 30 天记录。运动消耗、睡眠质量可填写在备注中。
- 「生活记录」可按日期和心情回顾，复用清单会重置勾选。「资料知识库」支持文件夹路径、标题和正文搜索、书签、Markdown 预览。本机暂存未提交的正文草稿，点击保存才会写入云端。在共享设备上请留意浏览器存储。「复盘总结」可按所选日期插入日、周或月汇总并补写心得，周一为每周起点。
- 「财务管理」按月、按记账分类汇总预算和储蓄目标，同类同月多笔目标相加。金额按分保存。CSV 首行为 `日期,类型,分类,标题,金额,备注`，日期如 `2026-12-31`，类型可填收入、支出、预算、储蓄或储蓄目标，金额为正数，最多两位小数。每次追加 1–50 行，最大 1 MB，不去重。导出范围是所选月份的有效流水与目标，不含标签等元数据。
- 点击侧栏标签聚合查看关联记录。个人设置可切换本机主题、下载 JSON 或 Markdown 备份，包含个人资料、分类、标签、各模块记录和回收站，不含登录凭据或未提交的草稿。导出期间请避免并行修改，备份文件含私人数据，需妥善保管。
- 暂未实现照片与附件上传、自动周期家务、文件夹树管理、任务编辑页反向引用、学习记录自动排程和 AI 助手。

### 验证与部署边界

在 `backend/` 运行 `uv run pytest -q`、`uv run ruff check .`、`uv run mypy --ignore-missing-imports *.py` 和 `uv run alembic check`。在 `frontend/` 运行 `npm run lint` 和 `npm run build`。

端到端测试需要 Chrome，且会注册测试账号。另开两个终端，在 `backend/` 中执行以下命令启动独立测试库。

```sh
export DATABASE_URL="sqlite:///$(mktemp -d)/test.db"
uv run alembic upgrade head
uv run uvicorn main:app --port 8012
```

在 `frontend/` 中运行 `API_TARGET=http://127.0.0.1:8012 npm run dev -- --port 5174 --strictPort`，再从该目录执行 `TEST_URL=http://localhost:5174 npm test`。

生产构建生成 PWA 清单和静态资源缓存。业务数据仍需在线访问。仅在本机使用开发服务器。线上使用 Python Workers + FastAPI、Cloudflare Pages 和 D1。当前提供站内提醒，尚未接入 R2、系统推送或 AI 服务，未进行免费层并发负载测试。

### 更新 Cloudflare 部署

旧版 D1 升级前先导出备份。对尚未包含七张扩展表的 Phase 1 数据库执行一次 `wrangler d1 execute assignment-management-platform --remote --file cloud/modules.sql`。现有生产库已经执行，无需重复。新安装的 Alembic 数据库直接升级到 head 即可。

1. 安装 Node.js 24、npm、uv 和 Wrangler。使用 `uv tool install workers-py --python 3.12` 安装 pywrangler。执行 `wrangler login`，确认有 Workers 脚本、Pages 和 D1 的写入权限。
2. 在仓库根目录确认 `wrangler.jsonc` 中的 Worker 和 D1 绑定指向目标环境。重新部署现有服务使用 `./cloud/deploy.sh`。该命令构建云端前端、准备共享 Python 逻辑与农历表，先发布内部 Worker，再将前端和 API 转发函数发布到 Pages 的 main 分支。检查 `pages/wrangler.jsonc` 中的 API 服务绑定是否指向该 Worker。仅验证 Worker 构建并跳过 Pages 发布可追加 `--dry-run`。普通的 `npm run build` 面向本地后端，不能直接替代云端构建。
3. 访问 [健康检查](https://assignment-management-platform.pages.dev/api/v1/health)，并验证登录和任务读写。发布不会重建 D1 或导入 Docker 数据。数据库结构变更需另行执行对应迁移。

**初次迁移到新的空库**时，先在仓库外的受限目录内保留 SQLite 一致性备份。准备独立随机的 `JWT_SECRET_KEY`、`PASSWORD_PEPPER` 和 `INVITE_CODE`，保存在专用 JSON 文件并通过 `--secrets-file` 注入 Worker。不要将文件或导出结果提交到 Git。不要直接替换 `PASSWORD_PEPPER`，否则已迁移的账号无法登录。

```sh
umask 077
python3 backend/export_d1.py "$BACKUP" "$SECRETS_FILE" "$PRIVATE_SQL"
wrangler d1 execute "$NEW_DATABASE" --remote --file "$PRIVATE_SQL"
./cloud/deploy.sh --secrets-file "$SECRETS_FILE"
```

脚本只支持项目现有的 Argon2id 参数。云端前端在浏览器中执行 Argon2id，Worker 使用单独保管的密钥校验登录凭据，并限制认证请求频率。备份、迁移文件和认证请求均应按敏感数据处理。登录后访问令牌保存在内存中，刷新会话使用 Secure、HttpOnly Cookie。

## 核心功能模块（规划）

- **工作台（Dashboard）**：动态问候语、公历与**中国农历**日期、4 项任务 KPI、今日时间安排时间轴、任务分类 Tab、月历排程（含日程圆点）、6 大分类入口、本周完成率环形图、重要提醒与 6 个底部快捷入口。
- **P0 核心模块**：任务管理、日程日历、分类与「我的标签」、站内/Web Push/可选 Bark 提醒通知、多账号注册与数据隔离（`user_id`）。
- **P1 扩展模块**：项目管理、学习成长、健康管理、生活记录、财务管理（整数分存储 + 预算预警）、资料知识库（Markdown）、复盘总结与全量备份导出。
- **P2 AI 助手**：自然语言解析新建任务/日程（需二次确认）、自动生成工作周报与复盘草稿、知识库 RAG 问答。

## 技术选型与架构

- **后端主语言**：`Python 3.12` + `FastAPI`（运行于 Cloudflare Python Workers；本地开发使用 FastAPI + SQLite）。
- **前端与 PWA（方案 A）**：`React 18` + `Vite` + `TypeScript` + `Tailwind CSS` + `vite-plugin-pwa`。静态页面通过 Cloudflare Pages 分发（不消耗 Worker CPU 额度），并支持通过 **Capacitor iOS** 封装为原生 iOS App。
- **数据库与存储**：`Cloudflare D1`（Serverless SQLite，免费 500 万读/10 万写/天、5 GB）+ `Cloudflare R2`（免费 10 GB 对象存储，零流量费）。
- **定时提醒**：`Cloudflare Cron Triggers` + Web Push（VAPID）+ 可选 Bark iOS 推送。
- **免费实用 AI 接口**：默认推荐 **Cloudflare Workers AI**（免费 10,000 Neurons/天，内网直连），搭配 **Google Gemini API 免费层（Gemini Flash）** 作为长文本/高质量兜底；接口层保持 OpenAI 协议兼容。
- **账号模式**：支持多账号注册（可通过 `ALLOW_REGISTRATION` 与可选 `INVITE_CODE` 控制），所有查询强制按 `user_id` 隔离。

## 目录结构

```text
Assignment-Management-Platform/
├── docs/
│   ├── requirements.md          # 由 Google Docs 同步的需求文档（PRD V1.1）
│   └── requirements-assets/     # 文档内嵌图片资源
├── sync/                        # Google Docs → GitHub 实时同步 Worker（参考 Cooking-Menu）
├── backend/                     # Python FastAPI 后端
├── frontend/                    # React + Vite + Tailwind PWA 前端
├── .env.example                 # 环境变量模板（严禁提交真实密钥）
├── AGENTS.md                    # 开发与提交流程约定（对齐 Cooking-Menu）
└── README.md                    # 本说明与更新日志
```

## 需求文档与实时同步

请在顶部链接的 Google Docs 中编辑需求。独立 Cloudflare Worker `amp-doc-sync` 每分钟检查一次公开导出。配置仓库专用 `GITHUB_TOKEN` 后，Worker 将正文、缺失配图和本页更新日志一次提交到 GitHub 的 `main` 分支。相同内容不会产生重复提交，未授权时仅检查导出。

同步方向为 Google Docs → GitHub。云端不依赖本机 Docker，不会直接改写本地文件。工作区干净时可运行 `git pull --ff-only origin main` 获取最新镜像。详见 [同步授权、运行日志与排错](sync/README.md)。

## 开发阶段规划

1. **Phase 0**：搭建 Monorepo 脚手架（`backend/`、`frontend/`、`wrangler.jsonc`、`tokens.css`、基础测试）。
2. **Phase 1**：多账号认证、分类/标签、任务/日程/提醒、农历服务与参考图样式的工作台首页。
3. **Phase 2**：项目管理、学习成长、健康管理、生活记录、财务管理、资料知识库与复盘总结。
4. **Phase 3**：PWA 离线缓存与写队列、Web Push / Bark 推送、iOS Safari 体验适配。
5. **Phase 4**：AI 助手（Workers AI + Gemini 免费层）、自然语言确认卡片、周报生成与知识库 RAG。
6. **Phase 5**：使用 Capacitor 封装 iOS 原生 App（APNs、Face ID、WidgetKit 规划）。

## 更新日志

每次完成改动时，同步更新使用说明和本节。最新记录排在最前。

### 2026-12-31 · 在线需求文档同步

- 已同步 Google Docs 需求正文。可在仓库内直接阅读更新后的需求。

### 2026-12-31 · 在线需求文档同步

- 已同步 Google Docs 需求正文。可在仓库内直接阅读更新后的需求。

### 2026-12-31 · 在线需求文档同步

- 已同步 Google Docs 需求正文。可在仓库内直接阅读更新后的需求。

### 2026-12-31 · 在线需求文档同步

- 已同步 Google Docs 需求正文。可在仓库内直接阅读更新后的需求。

### 2026-12-31 · 在线需求文档同步

- 已同步 Google Docs 需求正文。可在仓库内直接阅读更新后的需求。

### 2026-12-31 · 在线需求文档同步

- 已同步 Google Docs 需求正文。可在仓库内直接阅读更新后的需求。

### 2026-12-31 · 在线需求文档同步

- 已同步 Google Docs 需求正文。可在仓库内直接阅读更新后的需求。

### 2026-12-31 · 在线需求文档同步

- 已同步 Google Docs 需求正文。可在仓库内直接阅读更新后的需求。

### 2026-12-31 · 七个独立模块与个人备份

- 根据 v1.1 PRD 在独立 Pages 域名上线项目、学习、健康、生活、财务、资料和复盘页面，增加跨模块标签查询、主题、JSON 与 Markdown 备份。原任务和笔记仍在原处，未自动转换。
- 已备份 D1，新增七张表和索引，发布 Python Worker 与 Pages。六项后端测试、迁移一致性检查、Ruff、mypy、ESLint、TypeScript 和云端生产构建通过。
- 两项 Playwright 测试通过，覆盖金额与跨年周期、线上七模块读写、清单勾选、CSV 导出与追加、复盘汇总、跨模块标签及含回收站的 JSON 备份。Chrome 模拟 390 像素宽度无横向溢出，未验证真机。线上临时测试账号已清理。

### 2026-12-31 · 工作台独立域名

- 启用 `assignment-management-platform.pages.dev`，关闭工作台原来的 workers.dev 公开入口。请更新书签并重新登录，原账号与 D1 数据不变。
- Pages 通过内部服务绑定转发同源 API 请求。已验证新地址首页、数据库健康检查、注册、刷新和重新登录，旧地址首页及 API 均返回 404。临时账号已清理。

### 2026-12-30 · Cloudflare 上线与 Docker 数据迁移

- 部署 HTTPS 工作台、Python Worker 和 D1。已完成一次性迁移和逐表核对，保留原 Docker 数据卷，用户可以沿用原账号重新登录。云端新账号采用邀请码注册。
- 抽取共用的业务校验、时间安排、周统计和日历导出逻辑，在构建时预计算农历数据。提供可重复部署脚本与空库导入工具。
- 通过 5 项后端测试。使用临时账号在云端验证注册、登录、刷新、任务与日程读写、提前提醒、日历导出、批量完成、恢复和跨账号隔离。已清理测试数据并再次核对原始记录。

### 2026-12-30 · 在线需求文档同步

- 已同步 Google Docs 需求正文。可在仓库内直接阅读更新后的需求。

### 2026-12-30 · 在线需求文档同步

- 已同步 Google Docs 需求正文。可在仓库内直接阅读更新后的需求。

### 2026-12-30 · 在线需求文档与配图同步

- 接入 Google Docs Markdown 导出，更新仓库需求镜像并分离内嵌设计图。保留原有参考图，已有链接仍可使用。
- 部署独立 Cloudflare Worker 和每分钟定时检查，关闭公开触发入口。增加无变化跳过、缺图补齐、同次提交更新日志和并发保护。写回需要仓库专用令牌。
- 通过 4 项离线测试，连续两次读取在线文档得到一致的正文和图片路径。

### 2026-12-30 · Docker 运行环境与并行开发

- 为 Compose 增加可配置的本机端口和前端代理健康检查，支持本地版与容器版同时运行。补充启动、停止和数据卷说明。
- 在 Apple Silicon Mac 上使用 Colima 与 Docker Compose 启动两端，重启虚拟机后再次通过健康检查。独立 Compose 测试卷上的 Chrome 端到端测试通过，测试卷已清理。
- 使用独立 Node.js 24 和 npm 验证前端 lint、生产构建，后端 4 个测试通过。Wrangler 静态资源预检通过，未部署云端。

### 2026-12-30 · 本地开发环境与核心工作台

- 新增 FastAPI、SQLite 迁移、多账号注册登录和 React 响应式工作台。用户可按账号管理任务、日程、分类、标签、提醒与笔记，查看农历、时间轴、月历标记、周进度及周报草稿。
- 支持批量完成、回收站、拖拽排程、重复日程与日历导出。补充本地启动、测试、PWA 构建与配置说明。
- 已在独立测试库验证迁移，4 个 pytest 测试、Ruff、mypy、ESLint、TypeScript 与前端生产构建通过。Chrome 端到端测试覆盖注册、勾选、刷新、日程、提醒、切月、周视图、导出、退出与重新登录，并检查 1360、800、390 像素宽度下页面无横向溢出。未部署云端或验证真机。

### 2026-12-30 · 初始化仓库与 V1.1 需求文档

- 创建公开仓库 `wang03-git/Assignment-Management-Platform`，并初始化 `README.md`、`AGENTS.md`（约定对齐 `Cooking-Menu`）、`.gitignore`、`.env.example`。
- 从在线 Google Docs 导出 V1.1 需求文档至 `docs/requirements.md`，并将参考设计稿分离保存至 `docs/requirements-assets/reference-dashboard.jpg`（正文体积由 526 KB 精简至 40 KB）。
- 确定前端采用方案 A（React + Vite + Tailwind PWA），目标部署于 Cloudflare 免费层，预留多账号注册与 iOS 原生 App 演进路径。
- 添加 `sync/` 实时文档同步 Worker 模板（每分钟检查更新并分离图片资源）。当前仅完成仓库与文档初始化，尚未创建应用代码或部署 Cloudflare 服务。
