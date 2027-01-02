# Assignment Management Platform · 个人管理工作台

面向个人与小家庭的「工作·学习·生活·成长」一体化效率工作台。Web + PWA 先行，已部署至 **Cloudflare Pages + Workers + D1**，后续平滑封装部署至 **iOS 原生 App**。

**[V1.3 需求文档（仓库镜像）](docs/requirements.md)** · **[Google Docs 在线 PRD](https://docs.google.com/document/d/1rAi0tuPhLzBU8Yd8OElfFYb6RcL_dOOdAbljJ2TJD0Q/edit)** · [技术选型](#技术选型与架构) · [文档同步](#需求文档与实时同步) · [开发阶段](#开发阶段规划) · [更新日志](#更新日志)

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

- 工作台「工作与生活分类」的六个入口分别打开专用表单。工作规划使用项目组、项目目标和里程碑，学习成长使用课程、学习时长和目标分钟，健康管理按运动、睡眠等类型切换字段，生活事务使用清单、心情和家务重复规则，财务管理使用收支类型、记账分类和金额。长期目标沿用项目数据，单独显示目标周期、截止日期、达成标准和里程碑完成率。
- 通过卡片新建时自动选中对应分类，已有记录保留原分类。工作规划不显示长期目标，侧栏「项目管理」仍可查看全部项目。点击「分类任务」可查看以往归入该分类的任务。入口按预设名称识别，自定义或改名后的分类可选择模块查看分类记录。

- 侧栏按工作枢纽、知识与记录、洞察与成长、智能与系统分组。点顶部搜索或按 ⌘K / Ctrl+K 检索任务、日程、项目和资料标题，每类最多 5 条。工作台快速录入栏点击「发送给 AI」后会将输入交给 Workers AI，确认前不会创建记录。
- 按 **N** 或点击「新建任务」。任务按截止日和排程覆盖日显示，同日仅计一次。待安排统计未完成、未取消且无截止或排程时间的任务。周完成率按所选日期所在周的任务去重计算。点击日期查看当日安排，点击月份标题回到今天。
- 「任务管理」支持当日、本周、已逾期、项目、重点和优先级筛选，汇总未完成且未取消任务的预估时长。看板每列独立分页，可拖动或用状态下拉框换列。项目卡片可直接新建关联任务，有任务时按任务完成率显示进度，否则按里程碑计算。任务列表支持搜索筛选、批量完成、编辑子任务和恢复回收站记录。标签和分类筛选可在任务、日程、笔记和提醒列表间保留。有引用的分类和标签需要先解除关联才能删除。
- 「日程日历」提供月、周、日视图。桌面端可拖动任务到月历，确认后排入 09:00–10:00。也可以在任务里指定起止时间。创建重复日程会生成 2–52 条独立记录，可逐条编辑。工作日指周一至周五，按月重复时跳过无对应日期的月份。在线保存日程或排程任务时会检查拟定时段及每次重复，跨日、拖放、学习排程与 AI 日程确认也会提示冲突。首尾相接不算重叠，已取消、已删除和当前编辑的记录不参与比较。提示后仍可确认保存，离线新建排程任务时无法检查冲突。导出 `.ics` 包含当前账号的日程和已排程任务。
- 可新建独立提醒，或在任务和日程中设置提前 10、15、30 分钟或 1 天提醒。关联提醒跟随开始时间，没有开始时间时使用截止时间。点击关联提醒打开原记录。打开页面时，铃铛根据已加载的到期未读提醒显示红点。云端还可开启系统推送。
- 「项目管理」可关联任务、日程、笔记和资料，显示已完成任务占比，支持里程碑和归档。「学习成长」按课程汇总累计分钟，统计本周、本月时长。「健康管理」按类型、习惯名称和单位展示近 7 或 30 天记录。运动可记录时长、消耗，睡眠可记录质量。学习记录可选择开始时间排入日程，排程后回工作台查看。
- 「生活记录」可按日期和心情回顾，复用清单会重置勾选。新建家务可按日、周、月生成 2–52 条独立记录。工作台和知识库的快捷收集可新建灵感日记、网页书签，云端另可上传资料和摘录图片。附件在保存记录后上传，草稿不含附件。知识库支持星标收藏和四个常用顶层文件夹。「资料知识库」支持按斜杠分层的文件夹筛选、标题和正文搜索、书签、Markdown 预览。点击子文件夹逐层浏览，编辑文件夹路径即可移动资料。草稿先存本机，云端版停止输入约 1.2 秒后自动同步标题、正文、路径、网址、日期、类型、分类、标签和关联。每个账号可保留一份新建草稿和每篇资料各一份编辑草稿。重开编辑器可选择恢复，跨设备版本冲突时请核对两份草稿。点击保存才会写入正式资料并清理对应版本的草稿。请使用可信设备。「复盘总结」可按所选日期插入日、周或月汇总并补写心得，周一为每周起点。
- 「财务管理」按月、按记账分类汇总预算和储蓄目标，同类同月多笔目标相加。金额按分保存。CSV 首行为 `日期,类型,分类,标题,金额,备注`，日期如 `2026-12-31`，类型可填收入、支出、预算、储蓄或储蓄目标，金额为正数，最多两位小数。每次追加 1–50 行，最大 1 MB，不去重。导出范围是所选月份的有效流水与目标，不含标签等元数据。
- 点击侧栏标签聚合查看关联记录。个人设置可切换本机主题、下载 JSON 或 Markdown 备份，包含个人资料、分类、标签、各模块记录和回收站。云端还包含 AI 问答历史、头像及附件（Data URL 格式），不含登录凭据或未提交的草稿。导出期间请避免并行修改，备份文件含私人数据，需妥善保管。
- 编辑已保存的任务可关联资料。编辑生活记录、随手笔记或资料时可上传、预览图片或下载附件，每条记录最多 50 个文件，每个不超过 20 MB，支持 PNG、JPEG、WebP、PDF。个人设置可以切换深色主题并上传 2 MB 以内的头像。附件写入和删除即时生效。大批附件会增加导出时的内存占用。

### 安装、离线和推送

- 在 Chrome 中打开[工作台](https://assignment-management-platform.pages.dev/)后选择安装。iPhone 在 Safari 页面菜单点「共享」，如有需要展开「查看更多」，点「添加到主屏幕」，保留「作为网页 App 打开」并从图标启动。首次使用需联网登录。
- 云端版在浏览器 IndexedDB 中按账号缓存最近加载的工作台、任务列表和日程。在线切换日期、重访任务和日程列表时可先显示本账号缓存，再按网络结果刷新。断网可查看缓存、创建任务、切换任务完成状态。页面打开时联网会自动重放，关闭页面后下次打开同步。任务已在其他设备修改时可以选择采用离线状态或保留云端状态。其他编辑操作需要联网。
- 仅在可信设备上使用。未同步前不要清除浏览器数据。退出登录会清理该账号的缓存页面，待发送的任务和未提交的知识库草稿仍保留在设备上。
- 个人设置 → 开启系统推送 → 允许通知。首次订阅会收到测试通知。Cron 每分钟检查一次最近一小时内到期的未读提醒，每轮最多发送 8 条 Web Push。点击通知会打开原记录。关闭推送仅影响本设备。

### 版本与更新

- 登录页下方和「设置」中显示应用版本和本次构建的 Git 提交前 10 位。点「更新日志」可查看功能变更，点「检查更新」可立即查询。应用版本与 PRD 版本独立。
- 打开应用、切回前台、网络恢复时自动检查，保持前台时每 30 分钟再检查一次。已安装的新版在安全时刷新。弹窗开启或登录框已有内容时暂缓刷新，先保存或关闭编辑器。选择「立即更新」并确认会放弃未保存的输入。离线时仍可用已有缓存。首次从旧版升级时如未看到版本号，请联网后关闭并重新打开工作台。
- 发布功能版本时，在 `frontend/releases.json` 顶部添加版本号、日期和面向使用者的说明。日常代码发布也会自动变更构建号。`/version.json` 不进入预缓存，不需要数据库或付费更新服务。

### 云端 AI 助手

- 问答保存历史，上下文带最近四轮，可清空。快速录入可输入「明天下午三点开会一小时，提前 15 分钟提醒」，核对日期、时间或金额后确认创建。解析失败时可在表单修正类型、标题、日期、金额或时间，预览后再确认。模型不能自行写入任务、日程或账目。
- 资料问答在当前账号全部未删除资料中检索标题和正文。D1 按 650 字分段，相邻段重叠 100 字，写入、编辑、删除和恢复时由数据库触发器同步维护全文索引。按最多 24 个词或中文三字组合检索，最多比较 64 个候选段，选 8 段向量重排后返回最多 3 段。仅一两个字时只查最近索引的 64 段。热门查询在同一服务实例缓存候选编号 15 秒，期间新增资料可能稍后出现，命中后仍核对账号与有效记录。向量服务不可用时使用关键词排序。PDF 和图片内容不参与检索。
- 工作周报与日、周、月复盘可选日期，按账号时区的周期起点（含）和下一周期起点（不含）读取已完成任务、与周期重叠的项目当前已完成里程碑、学习分钟及运动次数。财务和健康明细默认不发送。输入内容和选定资料会交给所选模型。草稿可编辑、下载 Markdown 或确认存入复盘。模型中断时会显示模板提示，请核实后保存。

### 验证与部署边界

在 `backend/` 运行 `uv run pytest -q`、`uv run ruff check .`、`uv run mypy --ignore-missing-imports *.py` 和 `uv run alembic check`。在 `frontend/` 运行 `npm run lint` 和 `npm run build`。

端到端测试需要 Chrome，且会注册测试账号。另开两个终端，在 `backend/` 中执行以下命令启动独立测试库。

```sh
export DATABASE_URL="sqlite:///$(mktemp -d)/test.db"
uv run alembic upgrade head
uv run uvicorn main:app --port 8012
```

在 `frontend/` 中运行 `API_TARGET=http://127.0.0.1:8012 npm run dev -- --port 5174 --strictPort`，再从该目录执行 `TEST_URL=http://localhost:5174 npm test`。

云端专用功能使用内部服务绑定，本地 Python 和 Docker 主要用于基础功能开发。运行 `cd services && npm ci && node --test web.test.js` 验证服务逻辑。云端 Playwright 测试使用独立测试邮箱和邀请码，按文件分别设置 `TEST_URL`、`TEST_EMAIL` 和 `TEST_INVITE`，每次使用新测试账号并在验证后清理。在本地测试环境执行 `AUDIT_THEMES=1 npm test -- categories.spec.ts` 检查分类与三套主题的文字对比度。运行 `npx playwright install webkit` 后可用 `MOBILE_WEBKIT=1 npm test -- categories.spec.ts -g 分类卡片` 检查 390 × 844 的移动布局。云端两项测试请按用例分别注册不同的测试账号。并发验证仅覆盖小规模请求，尚未完成手机真机验收。

### GitHub 自动测试与部署

- [工作台流水线](https://github.com/wang03-git/Assignment-Management-Platform/actions/workflows/workbench.yml) 使用公开仓库的标准 Linux 运行器。向 main 提交代码或发起合并请求后执行 `./cloud/check.sh`。仅修改 Markdown 或 docs 的推送跳过，避免需求同步触发生产发布。测试使用临时 SQLite 库和本机浏览器，无生产密钥。开发机复现需要 Node.js 24、Chrome、uv 及空闲的 8012 和 5174 端口。
- 仅通过测试的 main 推送或手动运行可进入 production 环境。环境只允许 main 分支。配置环境变量 `CLOUDFLARE_ACCOUNT_ID` 和环境密钥 `CLOUDFLARE_API_TOKEN`，令牌限定目标账号，供 Workers 脚本和 Pages 部署使用。密钥仅提供给发布步骤。禁止将令牌放在前端变量或仓库文件中。
- 生产构建与发布分开运行。发布串行执行，已被较新代码替代的提交会跳过。发布后比对独立域名的版本、首页和健康接口。失败时在 Actions 查看失败步骤，修复后重新运行。多个服务逐个发布，部分失败时需核对各自状态。数据库迁移与独立 PRD 同步 Worker 仍按下文单独管理。未开通付费资源，使用受现有平台免费配额约束。

### 更新 Cloudflare 部署

旧版 D1 升级前先导出备份。含全文检索虚拟表时整库导出会失败，可通过 Wrangler D1 Time Travel 保存升级前的恢复书签。已有 tasks 表且缺少 estimated_min、is_focus 和 project_id 三列时，执行一次 `wrangler d1 execute assignment-management-platform --remote --file cloud/task-planning.sql`，当前生产库已执行。已有 kb 表且还没有 is_starred 列时执行一次 `wrangler d1 execute assignment-management-platform --remote --file cloud/stars.sql`，当前生产库已完成。V1.3.1 首次发布前，在已有 kb 表的数据库执行 `wrangler d1 execute assignment-management-platform --remote --file services/chunks.sql` 建立检索索引并回填，现有生产库已执行。对尚未包含七张扩展表的 Phase 1 数据库执行一次 `wrangler d1 execute assignment-management-platform --remote --file cloud/modules.sql`。现有生产库已经执行，无需重复。新安装的 Alembic 数据库直接升级到 head 即可。旧版 D1 缺少健康扩展字段时执行一次 `cloud/health.sql`。新建云端数据库另需执行一次 `services/schema.sql`。新旧云端库都需执行 `services/drafts.sql` 添加资料草稿表，上述 D1 操作都使用同一条 Wrangler 命令替换文件名。现有生产库已完成这些操作。

1. 安装 Node.js 24、npm、uv 和 Wrangler。使用 `uv tool install workers-py --python 3.12` 安装 pywrangler。执行 `wrangler login`，确认有 Workers 脚本、Pages 和 D1 的写入权限。
2. 在仓库根目录确认 `wrangler.jsonc` 中的 Worker 和 D1 绑定指向目标环境。重新部署现有服务使用 `./cloud/deploy.sh`。该命令构建云端前端、准备共享 Python 逻辑与农历表，先发布 Python Worker 与 `services/` 中的内部服务，再将前端和 API 转发函数发布到 Pages 的 main 分支。检查 `pages/wrangler.jsonc` 中的 API 服务绑定是否指向该 Worker。仅验证 Worker 构建并跳过 Pages 发布可追加 `--dry-run`。普通的 `npm run build` 面向本地后端，不能直接替代云端构建。
3. 访问 [健康检查](https://assignment-management-platform.pages.dev/api/v1/health)，并验证登录和任务读写。发布不会重建 D1 或导入 Docker 数据。数据库结构变更需另行执行对应迁移。

**内部服务配置**

- `services/wrangler.jsonc` 绑定同一 D1、Python API、Workers AI 和私有 R2 桶。Pages 只对外提供同源 API。R2 保持私有，所有文件操作都校验记录归属。部署新环境时一并替换根目录、`services/` 和 `pages/` 中的服务和数据库绑定。
- 在 `services/` 下使用 `wrangler secret put VAPID` 保存包含 subject、publicKey、privateKey 的 VAPID JSON，密钥为 Base64URL。勿替换现有密钥，否则旧订阅需重建。可选 Bark 只为设置了 `BARK_USER_ID` 和 `BARK_KEY` 的指定账号向 Bark 服务发送提醒标题及跳转地址，默认未开启。
- 默认使用 Workers AI。可用 Wrangler Secrets 配置 `GEMINI_API_KEY`，用户选择允许备用服务后才会尝试 Gemini。自定义兼容接口使用 `AI_BASE_URL`、`AI_MODEL`、`AI_API_KEY`，地址需为受保护、Worker 可访问的 HTTPS 接口根路径（含 v1）。本机 Ollama 需先提供受保护的兼容入口。密钥不放进前端、仓库或 D1。
- Cron 按账号 ID 前缀在每日 UTC 00:00–04:15 分批将业务表和个人资料写入私有 R2，按星期轮换 7 份，不含会话、登录凭据和推送订阅。附件原件保存在 R2，快照不重复复制。需要包含认证数据的 D1 备份时，在可信主机上运行 `./cloud/backup.sh`，导出后在内存中校验 SQLite 完整性，默认保存在用户目录下的 `.local/share/assignment-management-platform/backups`。可通过 `AMP_BACKUPS` 指定受限目录。请勿将备份提交到 Git。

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
├── services/                    # R2、推送、每日备份和 AI 服务
├── pages/                       # 独立 Pages 域名与同源路由
├── cloud/                       # Python Worker、D1 和部署工具
├── backend/                     # Python FastAPI 后端
├── frontend/                    # React + Vite + Tailwind PWA 前端
├── .env.example                 # 环境变量模板（严禁提交真实密钥）
├── AGENTS.md                    # 开发与提交流程约定（对齐 Cooking-Menu）
└── README.md                    # 本说明与更新日志
```

## 需求文档与实时同步

请在顶部链接的 Google Docs 中编辑需求。独立 Cloudflare Worker `amp-doc-sync` 每分钟检查一次公开导出，连续的同日同步共用一条更新日志。配置仓库专用 `GITHUB_TOKEN` 后，Worker 将正文、缺失配图和本页更新日志一次提交到 GitHub 的 `main` 分支。相同内容不会产生重复提交。Google 导出偶尔会丢失全部行内代码格式，若仅有此类格式及标点转义差异，将保留已有的带格式镜像。未授权时仅检查导出。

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

### 2027-01-02 · 同名项目与分类的验收修正

- 分类跳转测试按控件名称检查选中值，避免同名项目引起误报。另用 51 条任务验证看板第 5 页，用 6 个项目验证桌面三列与 390px 单列布局。

### 2027-01-02 · V1.3.2 任务看板与项目进度

- 任务可按时间、项目、优先级与重点筛选，按筛选范围汇总剩余估时。项目按阶段展示，支持直接建任务。修复项目加载后预选关联被清空的问题。
- 已通过本地迁移检查、10 项 Python 测试、13 项 Node 测试和 8 项浏览器测试，覆盖拖拽、刷新持久化、390px 状态切换及三套主题对比度。生产 D1 已添加任务字段和索引。

### 2027-01-02 · 知识库收藏与快捷收集

- 增加私有星标、常用文件夹与四种快捷收集方式。已通过本地迁移、账号内星标持久化和网页收藏入口测试。云端已新增星标列及索引，并用独立测试记录验证图片上传和取消操作。

### 2027-01-02 · 分组导航、全局搜索与快速录入

- 支持搜索直达四类记录，保留移动端五个入口。新增工作台 AI 录入栏，未发送的内容会阻止自动刷新。
- 已通过跨账号搜索、结果上限、搜索直达、草稿预览和三主题对比度测试。上一批 V1.3.1 已完成线上离线重放、附件、资料问答及周报保存验证。

### 2027-01-02 · V1.3.1 编辑保护、报告查询与资料检索

- 删除、导入、冲突处理与更新改用站内确认，学习排程可选择时间。编辑器关闭时检查未保存字段，资料编辑保留自动草稿流程。
- 本地和云端按周期查询报告数据，快速录入可修正异常输出。资料改用同步维护的 D1 分段索引，避免后台排队期间漏检。生产库已执行增量建表，未改动资料原文。
- 本地 D1 模拟环境用 200 篇合成资料对比同一问题，旧查询读取 10,838 行，索引查询 2,810 行，缓存命中 4 行。实际消耗取决于内容和查询。

### 2027-01-02 · 合并连续的需求同步日志

- 同一天连续同步仅更新次数、最近时间和新增配图总数。合并 12 月 30 日与 31 日连续重复记录，保留人工开发日志和独立提交。

### 2027-01-02 · 在线需求文档同步

- 已同步 Google Docs 需求正文。可在仓库内直接阅读更新后的需求。

### 2027-01-01 · 在线需求文档同步

- 已同步 Google Docs 需求正文。可在仓库内直接阅读更新后的需求。

### 2027-01-01 · 启用云端自动部署

- 已配置仅允许 main 分支部署的 production 环境。工作台发布无需本机在线。轮换部署令牌时，在该环境更新同名密钥即可。
- [首次云端发布](https://github.com/wang03-git/Assignment-Management-Platform/actions/runs/52971391643) 的测试通过后，补齐凭据并重跑发布任务，两个 Worker 和 Pages 均部署成功。独立域名的版本文件、首页和健康接口校验通过。

### 2026-12-31 · 稳定主题对比度检查

- GitHub 首轮测试捕获了主题切换过程中的过渡色。改为等 CSS 过渡结束再检查三种主题，保留原有对比度标准。已核对线上 PWA 首版的版本文件、首页和健康接口。

### 2026-12-31 · PWA 版本管理与自动发布流程

- 登录页和设置新增版本号、更新日志、检查更新和手动应用新版。修复内联注册时 Service Worker 未自动接管的问题，联网或回到前台可自动检查，延迟刷新以保护编辑中的表单。
- 新增 GitHub Actions 测试和受限的生产发布步骤，发布后核对版本和健康状态。本地 Python 8 项、服务与同步 12 项、浏览器 6 项通过，包括真实双版本切换、离线和输入保护。已通过生产构建与 Python Worker 部署预检。

### 2026-12-31 · 修复分类跳转、专用表单和主题对比度

- 修复六张工作与生活分类卡片全部进入任务列表的问题。每个入口打开对应模块，自动预选分类，长期目标可查看里程碑进度。自定义分类可选模块，原有任务保留在「分类任务」中，无需迁移数据。
- 修复浅色按钮、深色看板、手机底栏和分类标记文字对比度。三套主题通过 axe 正文对比度自动扫描，覆盖 11 个导航入口、看板、编辑窗口、手机工作台及设置。
- 已发布到独立 Cloudflare Pages 域名。Python 8 项、内部服务和文档同步 12 项通过，Ruff、mypy、Alembic、前端 lint 和生产构建通过。正式域名 7 项 Playwright 测试通过，包括 Chrome 和移动 WebKit 的分类新建、保存与重新编辑。Lighthouse 12 移动模拟入口 FCP 1.22 秒，性能 99、无障碍 100、最佳实践 96。
- iPhone 17 模拟器（iOS 27.0）已验证 Safari 添加到主屏幕并独立启动。桌面 Chrome 收到线上定时推送。云端摘要接口 4 路并发共 24 次读取全部成功，含网络往返的 P95 为 470 ms。已清理 9 个临时账号。尚未验收手机真机安装与通知，未测免费层容量上限。

### 2026-12-31 · 跨日排程、云端草稿与知识库全文问答

- 对照线上 V1.1 核对 Web 和 PWA。日程、任务、拖放、学习排程与 AI 创建日程前统一检查重叠，覆盖跨日和重复规则。资料支持逐层浏览文件夹、自动同步表单草稿和版本冲突提示。问答检索覆盖旧资料与长文后段，附件内容仍不参与。
- 在线重访已缓存的日期及任务、日程列表时先预览再刷新。按需加载扩展模块，内联首屏样式，哈希资源启用长期缓存。已备份并校验 D1，添加独立草稿表，发布两个 Worker 与独立 Pages 站点。已比对生产首页、清单和 Service Worker。
- Python 8 项、服务 7 项、文档同步 5 项、线上 Chrome Playwright 4 项通过。已运行 Ruff、mypy、Alembic 检查、前端 lint 和生产构建。线上覆盖冲突取消、延迟网络下预览、清除本机草稿后云端恢复、长文问答和周报生成。9 个临时账号已清理。
- 本地临时库 35 条任务、100 次串行 TestClient 请求，工作台摘要 P95 为 2.73 ms。Lighthouse 12 单次移动模拟测得未登录入口 FCP 1.21 秒，性能 99、无障碍 100、最佳实践 96。尚未验证手机真机安装、全站主题对比度或免费层并发负载。

### 2026-12-31 · 需求同步去重

- 修复同一份 Google Docs 导出在两种 Markdown 格式间交替时生成重复提交的问题。保留已有历史。已比对两种实际导出，5 项同步测试通过，并已重新发布每分钟执行的同步 Worker。

### 2026-12-31 · 云端离线同步、推送、附件与 AI 助手

- 更新独立 Pages 站点和 Python Worker。新增内部服务处理私有 R2 附件、按账号轮换的每日记录备份、Cron 推送和流式 AI。现有账号沿用原 D1，未重新导入 Docker 数据。
- 断网时可重开最近工作台、新建和勾选任务，联网后自动同步。新增头像、深色主题、分层文件夹筛选、任务引用资料、学习排程、健康指标和周期家务。资料、笔记与生活记录支持附件。
- AI 支持对话、资料引用、待确认的任务、日程和记账建议，以及可编辑周报和复盘。模型异常时周报仍可使用真实数据模板。备份增加附件原件与对话历史。
- 通过 7 项 Python 测试、5 项服务测试、数据库迁移检查、Ruff、mypy、ESLint、TypeScript 和云端构建。独立测试账号验证了跨账号附件拒绝、文件内容校验、离线重放、附件和头像备份、财务确认写入、多轮问答、资料引用、模型周报及备用模板归档。Chrome 测试配置收到了 Cron 发出的 Web Push。已校验 D1 导出完整性，清理了本轮 D1 临时账号。
- 未做 iPhone 真机验收、Lighthouse 性能验收、大数据量及七日连续恢复演练。Bark 仅模拟测试，未启用 Gemini、Ollama 或其他外部接口。

### 2026-12-31 · 在线需求文档同步

- 已同步 Google Docs 需求正文。可在仓库内直接阅读更新后的需求。累计 8 次。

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

- 已同步 Google Docs 需求正文。可在仓库内直接阅读更新后的需求。累计 2 次。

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
