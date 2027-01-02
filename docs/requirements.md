# 个人管理工作台（Web \+ PWA）系统开发需求文档（PRD）

**版本：** v1.3 • **状态：** V1.2 已上线运行（PWA v1.2.1）；V1.3 系统审计与页面优化方案已定稿（详见第 14 章） • **日期：** 2027-01-02 • **开发语言：** Python 为主 • **目标形态：** Web \+ PWA（预留原生 App 演进） • **面向读者：** 产品负责人 / Codex AI 开发代理

---

# 1\. 文档目标与产品定位

本需求文档旨在为「个人管理工作台（工作·学习·生活·成长）」提供一套结构清晰、边界明确、可直接交由 **Codex** 分阶段编码实现的工程级规范。文档涵盖参考界面的完整信息架构、视觉设计令牌、核心业务模块、Python 后端与 PWA 前端架构、数据库模型、RESTful API 契约、AI 助手能力、非功能需求以及面向未来 iOS/Android 原生 App 的演进路径。

本产品定位为面向个人使用的一体化效率与生活管理平台，核心解决日程、任务、项目、学习、健康、生活记录、财务、知识库与复盘数据分散在多个应用中的痛点。系统强调**柔和治愈的视觉体验、低摩擦的快速录入、跨终端一致的离线可用性（PWA），以及面向数据的本地可控与长期复盘价值**。

## 1.1 目标与非目标

* **核心目标（Goal）**：以 Python（FastAPI）为核心构建统一的 API-First 后端服务，先行落地响应式 Web \+ PWA 应用，完整还原参考工作台的核心模块与交互；通过 OpenAPI 契约与模块化设计，确保后续可低成本封装或开发 iOS/Android 原生 App。  
* **核心目标（Goal）**：实现任务、日程、日历、分类、标签与统计指标的实时联动，支持中国农历日期显示、本地/云端提醒推送、离线浏览与草稿同步。  
* **核心目标（Goal）**：提供可插拔的 AI 助手模块，支持自然语言新建任务/日程、生成工作周报与复盘摘要，并基于个人资料知识库进行语义检索问答。  
* **非目标（Non-Goal）**：MVP 阶段不做重型多人团队协作（如复杂 RBAC 权限矩阵、企业级审批流）；多用户仅作为数据结构中的 `user_id` 预留字段，以单用户/小家庭自托管为首要场景。  
* **非目标（Non-Goal）**：MVP 阶段不直接对接真实银行账户自动记账或医疗器械硬件 SDK，财务与健康数据优先支持手动录入、CSV 导入及后续 API 扩展。  
* **非目标（Non-Goal）**：MVP 阶段不同步发布 iOS/Android 原生安装包，但所有前端资源、认证机制与 API 契约均须满足未来 Capacitor/Flutter/React Native 接入要求。

---

# 2\. 参考界面拆解与视觉设计规范

以下为参考设计稿的核心界面，整体采用柔和粉白卡片式仪表盘布局，兼顾美观度与高信息密度。

图 1：个人管理工作台主界面参考设计稿（工作·学习·生活·成长）

![][image1]

## 2.1 页面布局结构（桌面端）

工作台采用经典的\*\*「左侧固定导航栏 \+ 右侧主工作区」\*\*双栏布局，主工作区自上而下分为五个层级：

1. **顶部欢迎与状态栏**：左侧展示用户头像、动态时段问候语（如「早上好，小丽 👋」）与专注激励语；右侧展示公历日期、星期、**中国农历日期**（如「12月15日 周一 / 农历 冬月初六」）、通知铃铛（带未读红点）与设置图标。  
2. **KPI 概览卡片行（4 等分）**：展示「今日任务」「已完成」「进行中（含环形进度指示器）」「待安排」四个核心指标，点击可跳转至对应筛选状态的任务列表。  
3. **主网格内容区（两行 × 两列）**：  
   * 第一行左侧：**今日时间安排**（纵向时间轴，展示起止时间、图标、标题与完成/进行中/待办状态标识）。  
   * 第一行右侧：**任务管理**（带数量统计的分类 Tab：全部 / 工作 / 学习 / 生活，支持勾选完成、分类标签胶囊与截止日期提示，右上角「全部任务 \>」入口）。  
   * 第二行左侧：**日历排程**（周一为首的月历视图，支持前后切换月份，高亮当前选中日，日期下方以彩色圆点标识日程/任务存在）。  
   * 第二行右侧：**工作与生活分类**（2×3 网格入口：工作规划、学习成长、健康管理、生活事务、财务管理、长期目标）。  
4. **统计与提醒行（两列）**：左侧为**任务进度概览**（环形图展示本周完成率百分比及已完成/进行中/待开始计数）；右侧为**重要提醒**（带紧急性图标、时间、事项标题及「设置提醒 \>」入口）。  
5. **底部快捷入口栏（6 等分）**：新建任务、新建日程、工作汇报、随手笔记、资料库、AI 助手。

## 2.2 左侧导航与标签体系

左侧导航栏宽度建议 `220px`（平板可折叠为图标栏 `72px`，移动端转为底部 Tab Bar \+ 抽屉菜单）。顶部为品牌名称「个人管理工作台」及副标题「工作·学习·生活·成长」，中部为 11 个功能模块，底部为「我的标签」快速筛选区（工作、学习、生活、健康、家庭、长期目标）。

## 2.3 设计令牌（Design Tokens）

为了便于 Codex 在前端统一实现并支持后续主题切换，所有颜色、圆角、阴影与间距须抽离为 CSS 变量（默认主题为「柔粉玫瑰 Soft Rose」，同时预留亮色商务蓝、护眼绿与深色模式）。

| 令牌类别 | 变量名 | 默认值（Soft Rose） | 使用说明 |
| :---- | :---- | :---- | :---- |
| 页面背景 | `--bg-canvas` | `#FDF0F4` | 主工作区浅粉渐变底色 |
| 侧边栏背景 | `--bg-sidebar` | `#FCE8EE` | 左侧导航栏底色 |
| 卡片表面 | `--bg-surface` | `#FFFFFF` | 模块卡片、弹窗、输入框底色 |
| 主强调色 | `--color-primary` | `#E05A8D` | 选中日期、激活 Tab、主按钮、进度环 |
| 主色浅底 | `--color-primary-soft` | `#FBE3EC` | 侧边栏激活项、快捷图标底色 |
| 成功色 | `--color-success` | `#2E9B5F` | 已完成状态勾标 |
| 警示/紧急 | `--color-danger` | `#D93025` | 重要紧急提醒、逾期标签 |
| 主文字色 | `--text-primary` | `#2C2A2E` | 标题、正文、核心数字 |
| 次文字色 | `--text-secondary` | `#7A757D` | 副标题、时间戳、辅助说明 |
| 边框色 | `--border-subtle` | `#F2DCE4` | 卡片描边、分割线 |
| 卡片圆角 | `--radius-card` | `16px` | 所有仪表盘卡片统一圆角 |
| 胶囊圆角 | `--radius-pill` | `9999px` | Tab、标签徽章、按钮 |
| 字体家族 | `--font-sans` | `Inter, "PingFang SC", "Microsoft YaHei", sans-serif` | 中英文混排清晰易读 |

## 2.4 响应式断点规范

* **桌面端（\>= 1200px）**：完整侧边栏 \+ 双列主网格 \+ 4 列 KPI \+ 6 列快捷入口。  
* **平板端（768px – 1199px）**：可折叠侧边栏 \+ 双列卡片紧凑排版 \+ 4 列 KPI。  
* **移动端 / PWA（\< 768px）**：隐藏侧边栏，顶部简化为问候语与通知按钮；底部固定 5 个高频 Tab（工作台、任务、日历、AI 助手、更多）；KPI 与快捷入口改为 2×2 或横向滚动卡片。

---

# 3\. 功能需求说明

本节按左侧导航模块与工作台核心能力定义功能范围与优先级。优先级定义：**P0** 为 MVP 必做核心闭环；**P1** 为完整工作台体验增强；**P2** 为 AI 深度自动化与原生扩展能力。

| 模块名称 | 优先级 | 核心功能点 | 验收标准（DoD） |
| :---- | :---- | :---- | :---- |
| 工作台（Dashboard） | P0 | 动态问候、公历/农历显示、4 个 KPI 卡片、今日时间轴、任务分类 Tab 卡片、月历排程、6 大分类入口、本周完成率环形图、重要提醒、6 个快捷入口 | 所有卡片数据来自后端聚合 API；勾选任务后 KPI 与环形图实时刷新；切换日历日期可联动筛选当天时间轴 |
| 任务管理 | P0 | 任务 CRUD、状态流转（待安排/待开始/进行中/已完成/已取消）、优先级、所属分类与多标签、截止时间、子任务清单、搜索与筛选 | 支持列表与看板视图切换；支持键盘快捷键新建；批量勾选与软删除恢复正常 |
| 日程日历 | P0 | 月/周/日视图、时间块（Time Block）创建与编辑、重复规则（每天/工作日/每周/每月）、任务拖入日历生成日程、农历与节假日标注 | 与「今日时间安排」共用同一数据源；时间冲突给予柔和提示；支持 `.ics` 日历导出 |
| 标签与分类 | P0 | 预设 6 大分类（工作规划/学习成长/健康管理/生活事务/财务管理/长期目标）与 6 个常用标签；支持用户自定义增删改查与颜色配置 | 任意模块条目均支持关联标签；点击左侧「我的标签」可跨模块聚合查看关联内容 |
| 提醒与通知 | P0 | 站内通知中心、未读角标、定时提醒规则（提前 10 分钟/30 分钟/1 天）、Web Push 浏览器推送 | 后台定时任务按时触发推送；用户点击推送可直接跳转对应任务或日程详情 |
| 项目管理 | P1 | 项目卡片（目标、起止时间、进度条、状态）、项目下关联任务/日程/资料/笔记、里程碑节点 | 任务完成后自动重算项目完成百分比；支持归档已完结项目 |
| 学习成长 | P1 | 学习主题与课程进度（如英语口语、专业证书）、每日打卡与学习时长统计、书单/笔记关联 | 可记录每次学习时长并汇总周/月学习报表；可联动「今日时间安排」 |
| 健康管理 | P1 | 运动记录（类型、时长、消耗）、饮食简记、睡眠时间与质量、体重/喝水等习惯指标追踪 | 提供近 7 天/30 天趋势折线图；支持自定义打卡习惯 |
| 生活记录 | P1 | 购物清单、家务周期任务、出行清单、心情日记与照片附件（随手笔记） | 支持勾选式购物清单与模板复用；支持按日期与心情标签回顾 |
| 财务管理 | P1 | 收支流水记账、分类预算设置、储蓄目标进度、月度收支统计与图表 | 预算超支百分比可视化预警；支持 CSV 导入导出 |
| 资料知识库 | P1 | 树形文件夹/分类管理、Markdown 文档编辑器、网页书签收藏、附件上传、全文检索 | 支持实时预览与自动保存；支持被任务/项目/学习模块双向引用 |
| 复盘总结 | P1 | 日/周/月复盘模板、自动汇总周期内完成任务数/学习时长/运动次数/收支情况、工作周报一键生成 | 可根据结构化模板手动补充心得并存档为历史复盘报告 |
| AI 助手 | P2 | 多轮对话、自然语言快速录入（解析意图生成任务/日程/记账）、周报与复盘草稿生成、基于知识库的 RAG 问答 | 写入类操作须弹出二次确认卡片；支持配置模型 API Key 与本地 Ollama |
| 系统设置与数据 | P0 | 个人信息与问候语配置、主题切换、时区设置（默认 `Asia/Shanghai`）、JSON/Markdown 全量数据导出与备份 | 支持一键导出个人全部数据备份包；敏感 API Key 仅后端加密存储 |

## 3.1 关键交互细节

* **农历与节假日计算**：后端通过 Python 库 `lunar-python` 统一返回当日公历、星期、农历（如「冬月初六」）、节气与法定节假日标记，确保 Web、PWA 与未来原生 App 口径一致。  
* **快捷入口联动**：点击底部「新建任务」「新建日程」「随手笔记」直接弹出轻量居中弹窗（移动端为底部抽屉 Bottom Sheet），无需离开工作台；「工作汇报」直接打开当周已聚合完成的任务列表并生成 Markdown 草稿；「资料库」和「AI 助手」支持快捷路由或侧边滑出面板。  
* **任务与时间块双向联动**：支持为某条任务绑定 `scheduled_start` / `scheduled_end`，绑定后自动出现在「今日时间安排」时间轴及月历圆点中；在时间轴点击完成圆圈，同步更新任务完成状态。

---

# 4\. 技术架构设计（Python 为主 \+ Web/PWA \+ 原生演进）

为了兼顾「主要开发语言选定 Python」「极致的 PWA 体验」以及「后续平滑部署原生 App」，本方案推荐采用 **Python API-First 单仓库（Monorepo）架构**。后端业务逻辑、鉴权、农历计算、定时提醒、报表聚合与 AI 编排全部由 Python 实现；前端作为轻量独立静态 PWA，严格通过 OpenAPI 契约与后端通信。

## 4.1 推荐技术栈选型

| 层级 | 推荐选型 | 备选方案 | 选型理由 |
| :---- | :---- | :---- | :---- |
| 后端主语言与框架 | **Python 3.12 \+ FastAPI** | Django \+ DRF | 原生异步、性能优秀、自动生成 OpenAPI 3.1 文档，非常适合 Codex 基于 Schema 协同开发 |
| ORM 与数据库迁移 | **SQLAlchemy 2.0 \+ Alembic** | SQLModel | 生态成熟，复杂查询与异步支持稳定，迁移版本可控 |
| 数据库 | **SQLite（本地开发/MVP）→ PostgreSQL（生产）** | MySQL | 开发期零配置启动，生产期平滑切换 PG 并支持 `pgvector` 扩展 |
| 缓存与定时任务 | **APScheduler（MVP）→ Celery/Taskiq \+ Redis（进阶）** | 仅系统 Cron | MVP 减少运维组件，单容器即可跑通提醒推送与每日统计任务 |
| 农历与数据校验 | **lunar-python \+ Pydantic v2** | sxtwl | 精准支持中国农历、干支与节气，Pydantic v2 提供强类型输入输出校验 |
| 文件与附件存储 | **本地磁盘挂载（MVP）→ S3 兼容对象存储** | MinIO | 统一抽象 `StorageService` 接口，方便自托管或云端部署 |
| AI 与 RAG 扩展 | **httpx / OpenAI SDK / LiteLLM 适配层** | LangChain | 轻量化封装，避免重框架依赖，便于接入 Gemini、OpenAI、DeepSeek 或本地 Ollama |
| Web \+ PWA 前端 | **React 18 \+ Vite \+ TypeScript \+ Tailwind CSS \+ vite-plugin-pwa** | FastAPI \+ HTMX \+ Alpine.js（纯 Python 快速原型） | React/Vite 生态提供最成熟的离线缓存、图表（ECharts/Recharts）、拖拽与 Capacitor 原生打包能力 |
| Web Push 推送 | **pywebpush（VAPID 协议）** | 轮询站内信 | 标准浏览器推送协议，PWA 安装到手机主屏后即可接收系统级通知 |

> **说明（关于前端选型权衡）：** 如果你希望项目尽可能减少前端工程复杂度，MVP 也可以用 FastAPI \+ Jinja2 \+ HTMX \+ Tailwind 快速跑通页面，但后续接入复杂离线同步与原生 App 时，独立的 API-First 前端（React/Vue \+ Vite）迁移成本更低、交互手感更好。本需求文档默认采用 **FastAPI（Python 核心）+ React/Vite PWA**，所有业务规则严格下沉到 Python 后端。

## 4.2 PWA 与未来原生 App 演进路径

本系统采用「一次构建后端，三阶段覆盖全终端」的策略，确保未来部署原生 App 时无需重写 Python 后端或核心业务：

1. **阶段一：响应式 Web**：桌面浏览器与手机浏览器均可直接访问，HTTPS 环境下启用完整认证与加密传输。  
2. **阶段二：PWA 可安装应用**：  
   * 配置 `manifest.webmanifest`（应用名「个人管理工作台」、`display: "standalone"`、粉白主题色 `#FDF0F4`、192px/512px 图标与快捷方式 Shortcuts）。  
   * 配置 Service Worker（Workbox）：静态资源 Cache-First，核心只读 API（今日概览、任务列表）采用 Stale-While-Revalidate，离线写操作暂存 IndexedDB 队列并在网络恢复后自动重放（Sync Queue）。  
   * 接入 Web Push（VAPID），支持后台提醒通知。  
3. **阶段三：原生 App 部署（iOS / Android）**：  
   * **推荐路径 A（最快落地）：Capacitor 封装**。直接复用现有 React/Vite PWA 构建产物打包为原生 iOS/Android 工程，按需接入原生推送（FCM/APNs）、生物识别解锁（Face ID/指纹）、本地提醒与桌面小组件。  
   * **推荐路径 B（极致原生体验）：Flutter / React Native 重构端侧**。基于 FastAPI 自动生成的 `openapi.json`，一键生成强类型 Dart/TypeScript API Client，Python 后端 100% 复用。

## 4.3 推荐项目目录结构（Codex 友好）

```
personal-workspace/
├── backend/                     # Python 主工程 (FastAPI)
│   ├── alembic/                 # 数据库迁移脚本
│   ├── app/
│   │   ├── main.py              # FastAPI 入口、路由挂载、生命周期
│   │   ├── core/                # config.py, security.py, db.py, logging.py
│   │   ├── models/              # SQLAlchemy ORM 模型（按模块拆分）
│   │   ├── schemas/             # Pydantic 请求/响应模型
│   │   ├── api/v1/              # REST 路由（dashboard, tasks, events, ...）
│   │   ├── services/            # 业务逻辑（农历、统计、提醒、导出、AI）
│   │   ├── workers/             # APScheduler 定时提醒与周期任务生成
│   │   └── utils/               # 通用工具函数
│   ├── tests/                   # pytest 单元与 API 集成测试
│   ├── pyproject.toml           # 依赖与 ruff/mypy/pytest 配置
│   └── Dockerfile
├── frontend/                    # Web + PWA 前端工程
│   ├── public/icons/            # PWA 图标集
│   ├── src/
│   │   ├── api/                 # 由 OpenAPI 生成的请求客户端
│   │   ├── components/          # 通用组件与卡片（KPI、Timeline、Calendar）
│   │   ├── pages/               # 对应左侧 11 个模块页面
│   │   ├── store/               # 前端状态与离线同步队列
│   │   ├── styles/tokens.css    # 设计令牌 CSS 变量（支持主题切换）
│   │   └── sw.ts                # Service Worker 与推送处理
│   ├── vite.config.ts           # vite-plugin-pwa 配置
│   └── package.json
├── docs/                        # 本 PRD、API 约定、部署文档
├── docker-compose.yml           # 一键启动 backend + db + frontend/caddy
└── .env.example                 # 环境变量模板（严禁提交真实密钥）
```

---

# 5\. 核心数据模型设计

所有业务表均遵循统一规范：使用 `UUID` 或自增 `BigInteger` 作为主键（推荐 **UUID 字符串** 以兼容未来的离线端生成主键与多端同步）；统一包含 `user_id`、`created_at`、`updated_at`（UTC 存储，前端按用户时区渲染）以及软删除字段 `deleted_at`（可选）。

| 数据表名 | 用途 | 核心字段与类型 | 关键索引与关系 |
| :---- | :---- | :---- | :---- |
| `users` | 用户账号与偏好 | `id`, `email`(唯一), `password_hash`, `display_name`, `avatar_url`, `greeting_motto`, `timezone`(默认`Asia/Shanghai`), `theme`(默认`soft_rose`), `settings_json` | 索引：`email` |
| `categories` | 工作与生活大分类 | `id`, `user_id`, `slug`(work/study/health/life/finance/goal), `name`, `subtitle`, `icon`, `color`, `sort_order`, `is_system` | 唯一：`(user_id, slug)` |
| `tags` | 用户标签 | `id`, `user_id`, `name`, `color`, `sort_order` | 唯一：`(user_id, name)` |
| `tag_links` | 多态标签关联 | `id`, `user_id`, `tag_id`, `entity_type`(task/event/project/note/kb), `entity_id` | 联合索引：`(user_id, entity_type, entity_id)` |
| `projects` | 项目管理 | `id`, `user_id`, `category_id`, `title`, `description`, `status`(active/paused/done/archived), `start_date`, `due_date`, `progress_pct` | 关联：`tasks.project_id` |
| `tasks` | 任务管理 | `id`, `user_id`, `category_id`, `project_id`(可空), `parent_task_id`(子任务), `title`, `description`, `status`(inbox/todo/in\_progress/done/cancelled), `priority`(1-4), `due_at`, `scheduled_start`, `scheduled_end`, `estimated_min`, `completed_at`, `sort_order` | 索引：`(user_id, status, due_at)`, `(user_id, scheduled_start)` |
| `events` | 日程与时间块 | `id`, `user_id`, `category_id`, `task_id`(可空), `title`, `description`, `start_at`, `end_at`, `all_day`, `icon`, `status`(pending/in\_progress/done), `recurrence_rule`(RRULE), `location` | 索引：`(user_id, start_at, end_at)` |
| `reminders` | 重要提醒规则 | `id`, `user_id`, `entity_type`, `entity_id`, `title`, `remind_at`, `severity`(normal/urgent), `channels_json`(in\_app/web\_push), `is_sent`, `sent_at`, `is_read` | 索引：`(is_sent, remind_at)` |
| `push_subscriptions` | PWA 推送订阅 | `id`, `user_id`, `endpoint`, `p256dh`, `auth`, `user_agent`, `is_active` | 唯一：`endpoint` |
| `learning_items` | 学习成长记录 | `id`, `user_id`, `title`, `kind`(course/book/skill/cert), `target_minutes`, `logged_minutes`, `status`, `notes_md`, `last_studied_at` | 关联：`learning_logs` |
| `health_logs` | 健康管理记录 | `id`, `user_id`, `log_date`, `kind`(workout/meal/sleep/weight/water), `value_num`, `unit`, `duration_min`, `note`, `meta_json` | 索引：`(user_id, log_date, kind)` |
| `life_entries` | 生活记录/清单 | `id`, `user_id`, `kind`(shopping/chore/travel/mood/note), `title`, `content_md`, `is_checked`, `entry_date`, `mood_score`, `meta_json` | 索引：`(user_id, kind, entry_date)` |
| `finance_records` | 财务收支流水 | `id`, `user_id`, `record_type`(income/expense/saving), `amount_cents`(整数分), `currency`(CNY), `category_name`, `occurred_at`, `note` | 索引：`(user_id, occurred_at)` |
| `finance_budgets` | 分类预算与储蓄目标 | `id`, `user_id`, `month`(YYYY-MM), `category_name`, `budget_cents`, `goal_target_cents` | 唯一：`(user_id, month, category_name)` |
| `kb_nodes` | 资料知识库 | `id`, `user_id`, `parent_id`(可空), `node_type`(folder/doc/bookmark/file), `title`, `content_md`, `url`, `file_path`, `mime_type`, `is_pinned` | 索引：`(user_id, parent_id)` |
| `reviews` | 复盘总结与周报 | `id`, `user_id`, `period_type`(daily/weekly/monthly/yearly), `period_start`, `period_end`, `title`, `summary_md`, `metrics_snapshot_json`, `ai_generated` | 索引：`(user_id, period_type, period_start)` |
| `ai_conversations` | AI 对话会话 | `id`, `user_id`, `title`, `provider`, `model`, `created_at` | 关联：`ai_messages` |
| `ai_messages` | AI 对话消息 | `id`, `conversation_id`, `role`(user/assistant/tool), `content`, `tool_calls_json`, `created_at` | 索引：`conversation_id` |

> **财务金额精度规范**：`amount_cents`、`budget_cents` 等金额字段一律以**最小货币单位（分）的整数**存储，严禁使用浮点数 `float`，避免精度丢失。

---

# 6\. API 接口契约规范（`/api/v1`）

后端统一使用 RESTful JSON 风格，并开启 FastAPI 自动文档 `/docs`（Swagger UI）与 `/openapi.json`。认证方式使用 **JWT（Access Token 短效 \+ HttpOnly Refresh Token Cookie）**，同时支持未来原生 App 切换为 `Authorization: Bearer` 令牌头。

## 6.1 统一响应格式与错误码

```json
// 成功响应（列表接口增加 pagination 字段）
{
  "data": { ... },
  "meta": {
    "request_id": "req_01j...",
    "server_time": "2026-12-30T05:00:00Z"
  }
}

// 错误响应（配合标准 HTTP 状态码 400 / 401 / 403 / 404 / 422 / 500）
{
  "error": {
    "code": "TASK_NOT_FOUND",
    "message": "任务不存在或已被删除",
    "details": {}
  }
}
```

## 6.2 核心接口清单

| 分组 | Method | 路径 | 功能说明 |
| :---- | :---- | :---- | :---- |
| 认证 | POST | `/api/v1/auth/register` / `login` / `refresh` / `logout` | 用户注册、登录、刷新令牌与登出 |
| 用户 | GET / PATCH | `/api/v1/me` | 获取/更新个人资料、问候语、时区与主题 |
| 工作台 | GET | `/api/v1/dashboard/summary?date=YYYY-MM-DD` | 一次性聚合返回问候信息、农历、KPI 计数、今日时间轴、待办任务 Tab、当月有事件日期点、本周完成率及重要提醒 |
| 任务 | GET / POST | `/api/v1/tasks` | 分页/筛选查询任务（支持 `status`, `category`, `tag`, `due`, `q`）；新建任务 |
| 任务 | GET / PATCH / DELETE | `/api/v1/tasks/{task_id}` | 查看、更新状态/字段、软删除任务 |
| 任务 | POST | `/api/v1/tasks/{task_id}/toggle` | 一键切换完成状态并同步返回最新 KPI 快照 |
| 日程 | GET / POST | `/api/v1/events?start=...&end=...` | 按时间范围查询日程与时间块；新建日程 |
| 日程 | PATCH / DELETE | `/api/v1/events/{event_id}` | 更新时间块（支持拖拽改期）或删除 |
| 日历 | GET | `/api/v1/calendar/month?year=2026&month=12` | 返回整月公历、农历、节气与每日事项计数圆点 |
| 分类/标签 | GET / POST / PATCH | `/api/v1/categories`, `/api/v1/tags` | 管理 6 大分类与自定义标签 |
| 提醒/推送 | GET / POST / PATCH | `/api/v1/reminders`, `/api/v1/push/subscribe` | 管理提醒列表、已读状态及 PWA Web Push 订阅 |
| 业务模块 | CRUD | `/api/v1/projects`, `/learning`, `/health`, `/life`, `/finance`, `/kb`, `/reviews` | 各扩展模块标准 CRUD 接口及统计接口（如 `/finance/summary?month=...`） |
| AI 助手 | POST | `/api/v1/ai/chat`（支持 SSE 流式） | 多轮对话、自然语言解析意图并返回待确认的 Tool Action 卡片 |
| AI 助手 | POST | `/api/v1/ai/actions/confirm` | 用户确认后执行 AI 建议的写入操作（新建任务/日程/记账等） |
| 导入导出 | GET | `/api/v1/export/backup` | 导出全量 JSON/Markdown 备份压缩包 |

---

# 7\. AI 助手与自动化能力设计

AI 助手定位为「个人效率副驾驶」，而不是孤立的聊天框。所有 AI 调用统一经过后端 `AIService` 适配器处理，前端不直接接触任何 LLM API Key。

* **自然语言快速录入**：用户说「明天下午 3 点和供应商对接 1 小时，提醒我提前 15 分钟」，AI 解析为结构化 `create_event` 与 `create_reminder` 建议卡片，**经用户一键确认后落库**，避免幻觉误操作。  
* **自动工作周报与复盘**：基于 `reviews` 聚合引擎读取指定周期的已完成任务、项目里程碑、学习时长与运动记录，交由 AI 润色为结构化周报（本周成果、关键问题、下周计划），支持直接编辑保存或导出 Markdown。  
* **知识库问答（RAG）**：在进阶阶段为 `kb_nodes` 文档生成分块与向量（支持 PostgreSQL `pgvector` 或本地轻量 FAISS），AI 回答学习或工作问题时自动附带个人笔记来源引用。  
* **模型可插拔与隐私保护**：通过环境变量或设置页配置兼容 OpenAI 格式的接口（如 Gemini、OpenAI、DeepSeek 或本地部署的 Ollama），并在提示词层支持开关「是否允许发送财务/健康明细」。

---

# 8\. 非功能性需求

* **安全性与隐私**：密码使用 `Argon2id` 或 `bcrypt` 哈希；JWT 密钥、VAPID 私钥与 LLM Key 仅通过环境变量读取，禁止写入代码仓库；开启严格 CORS 白名单、CSRF 防护（Cookie 模式下）与基础限流；所有文件上传校验 MIME 类型与大小上限（默认 20MB），防止路径穿越。  
* **性能指标**：工作台首屏 `/dashboard/summary` 服务端响应 P95 小于 `200ms`（本地/小规模数据）；前端 PWA 首屏 FCP 小于 `1.5s`，静态资源采用内容哈希强缓存。  
* **离线与可靠性**：PWA 断网时仍可查看最近缓存的工作台、任务与日程；离线新增/勾选任务写入本地队列，恢复联网后按时间戳或乐观锁同步。  
* **可移植与备份**：支持 Docker Compose 一键部署；提供每日自动数据库备份脚本与前端一键全量导出（JSON \+ Markdown），保证个人数据永不被单一平台锁定。  
* **无障碍与可用性**：所有按钮与图标具备 `aria-label` 与键盘焦点样式；支持浅色/深色对比度达标（正文对比度 \>= 4.5:1）。

---

# 9\. 分阶段开发计划（Codex 执行蓝图）

以下里程碑按依赖顺序编排，**每个阶段均包含明确的交付范围与验收命令**，方便直接投喂给 Codex 逐步迭代开发。

| 阶段 | 目标与交付内容 | 核心验收标准 |
| :---- | :---- | :---- |
| **Phase 0：工程脚手架与基础设施** | 创建 Monorepo 目录结构、FastAPI 项目（`pyproject.toml`）、SQLAlchemy \+ Alembic 初始配置、React/Vite/Tailwind 前端与 `tokens.css`、`docker-compose.yml`、`.env.example` | `docker compose up` 或本地双端启动成功；`/api/v1/health` 返回 200；`pytest` 与 `npm run build` 均通过 |
| **Phase 1：认证与 MVP 核心工作台** | 实现用户认证、分类/标签、`tasks`、`events`、`reminders` 与 `lunar-python` 农历服务；开发 `/dashboard/summary` 与完整参考图样式的主工作台页面（KPI、时间轴、任务 Tab、月历、6 大分类、完成率环形图、快捷入口） | 登录后完整呈现参考图布局与响应式适配；增删改查任务/日程后 KPI、时间轴、月历圆点与环形图实时联动 |
| **Phase 2：扩展生活与知识模块** | 依次完成项目管理、学习成长、健康管理、生活记录、财务管理（含预算预警与 CSV 导入导出）、资料知识库（Markdown 编辑器）与复盘总结模块 | 左侧 11 个导航模块全部可真实读写数据库；「我的标签」可跨模块筛选关联记录；全量备份导出可用 |
| **Phase 3：PWA 离线化与提醒推送** | 配置 `manifest.webmanifest`、Workbox Service Worker、IndexedDB 离线写队列；后端接入 APScheduler 与 `pywebpush`（VAPID）完成浏览器系统级推送 | Lighthouse PWA 检测核心项通过；手机 Chrome/Safari 可「添加到主屏幕」独立运行；离线勾选联网后自动同步；定时提醒成功弹窗推送 |
| **Phase 4：AI 助手与知识库检索** | 接入后端 `AIService` 适配器、SSE 流式对话、自然语言创建任务/日程确认卡片、一键生成工作周报；进阶接入文档向量检索（RAG） | 对话创建任务/日程需用户点击确认方可写入；可根据本周真实数据生成周报草稿 |
| **Phase 5：原生 App 打包与发布** | 引入 Capacitor 封装现有前端工程，配置 iOS/Android 工程、应用图标、启动屏、原生推送与生物识别解锁 | 成功构建调试包并连接同一套 Python HTTPS 后端稳定运行 |

---

# 10\. 测试、质量与部署规范

## 10.1 自动化测试与代码质量

* **后端（Python）**：使用 `pytest` \+ `pytest-asyncio` \+ `httpx` 编写单元测试与 API 集成测试（重点覆盖认证、任务状态流转、农历计算、月历聚合、金额分值计算、提醒调度）；使用 `ruff` 进行代码风格与 Lint 检查，`mypy` 进行核心服务类型检查。  
* **前端（Web \+ PWA）**：使用 `ESLint` \+ `TypeScript` 严格模式；关键流程（登录 → 新建任务 → 勾选完成 → 刷新保留状态 → 切换月历）使用 `Playwright` 编写端到端测试。

## 10.2 部署与 HTTPS 要求

* **PWA 强依赖 HTTPS**：浏览器仅在 `https://` 或 `localhost` 环境下允许注册 Service Worker 与 Web Push 推送。生产环境建议使用 `docker-compose.yml` 搭配 **Caddy**（自动签发 Let's Encrypt 证书）或 **Nginx** 反向代理前端静态资源与 `/api/` 接口。  
* **环境变量清单**（写入 `.env.example`）：`DATABASE_URL`、`JWT_SECRET_KEY`、`CORS_ORIGINS`、`VAPID_PUBLIC_KEY`、`VAPID_PRIVATE_KEY`、`VAPID_SUBJECT`、`AI_PROVIDER_BASE_URL`、`AI_API_KEY`、`AI_MODEL`、`UPLOAD_DIR`。

---

# 11\. 待确认的开放问题

在交由 Codex 启动 Phase 0 编码前，建议你确认以下 4 个关键决策：

1. **前端框架确认**：是否确认采用「Python FastAPI \+ React/Vite/Tailwind PWA」的分离架构？（若更偏好极简纯 Python 栈，可改为 FastAPI \+ Jinja2 \+ HTMX，但后续原生 App 需单独重写 UI 层。）  
2. **部署方式**：MVP 阶段优先面向**个人电脑本地运行**，还是直接部署到\*\*云服务器 / NAS（带公网 HTTPS）\*\*以便手机随时随地安装 PWA 使用？  
3. **默认 AI 模型供应商**：AI 助手优先接入哪家接口（如 Gemini、OpenAI、DeepSeek，还是本地 Ollama），以便提前预留对应配置模板？  
4. **单用户 vs 多用户**：首版是否仅个人单账号使用（开启注册关闭开关，仅保留登录），还是预留给家人共同注册使用？

---

*本文档为「个人管理工作台（Web \+ PWA）」系统开发需求文档 v1.1，可直接作为 Codex 开发的上下文规范。*

# 12\. V1.1 架构决策修订（已确认）

**修订说明（2026-12-30）：** 本章记录基于用户最新确认的架构与协作决策，覆盖前文（V1.0）中关于本地部署、单账号默认值、未定 AI 供应商及原生平台范围的待定项。后续交由 Codex 开发时，若与前文有冲突，一律以本章为准。

## 12.1 已确认核心决策汇总

| 决策项 | 最终选型 / 结论 | 关键原因与影响 |
| :---- | :---- | :---- |
| 前端架构 | React 18 \+ Vite \+ TypeScript \+ Tailwind CSS \+ vite-plugin-pwa | 静态资源走 Cloudflare Pages/Workers Assets（不耗 Worker CPU），离线队列完善，可无缝通过 Capacitor 封装 iOS App |
| 部署平台 | Cloudflare 免费层全栈（Workers \+ D1 \+ R2 \+ Cron Triggers） | 零服务器成本、自带全球 HTTPS（满足 PWA 强制要求），兼容本地 Python/SQLite 开发 |
| 后端语言 | Python 3.12（FastAPI on Cloudflare Python Workers） | 保留 Python 主语言；采用轻量 D1 SQL 查询层避免重型 ORM 触发免费版 10ms CPU 上限 |
| AI 模型接口 | Cloudflare Workers AI（主）+ Google Gemini API 免费层（备/长文本） | 两者均有慷慨免费额度且不拿数据训练；统一走 OpenAI 兼容适配层，支持按需切换 |
| 账号模式 | 支持多账号注册 \+ 严格 user\_id 数据隔离 | 支持 ALLOW\_REGISTRATION 开关与可选邀请码 INVITE\_CODE，防止公网地址被恶意注册 |
| 原生 App | 目标平台：iOS（Capacitor 封装为主路径） | 直接复用 React/Vite PWA 产物打包为 Xcode iOS 工程，按需接入 APNs、Face ID 与小组件 |
| 文档与协作 | 对齐 Cooking-Menu：Google Docs ↔ GitHub 实时同步 \+ README.md \+ AGENTS.md | 独立 sync/ Cloudflare Worker 每分钟同步至 docs/requirements.md 与 docs/requirements-assets/ |

## 12.2 前端选型对比（为什么选 React/Vite PWA）

前文提及两种方案：方案 A（React/Vite \+ Tailwind PWA，前后端分离）与方案 B（FastAPI \+ Jinja2 \+ HTMX 纯 Python 模板）。由于本项目明确计划部署在 Cloudflare 免费层并最终上 iOS 原生 App，方案 A 在长期成本与体验上具有决定性优势：

| 对比维度 | 方案 A：React \+ Vite PWA（推荐） | 方案 B：FastAPI \+ Jinja2 \+ HTMX |
| :---- | :---- | :---- |
| 离线可用性 | 强（Service Worker 缓存 \+ IndexedDB 离线写队列） | 弱（依赖服务端返回 HTML 片段） |
| 交互与图表 | 强（日历拖拽、环形图、底部抽屉流畅） | 中等（复杂状态联动需写较多零散脚本） |
| Cloudflare 免费额度 | 极友好（静态页面 0 CPU 消耗，仅 API 进 Worker） | 较吃紧（每次页面跳转都消耗 Worker CPU） |
| iOS 原生 App 复用 | 极高（Capacitor 直接打包现有前端工程） | 低（需另起炉灶重写一套 iOS UI） |
| 开发上手门槛 | 中等（Codex 生成 TS/React 组件非常成熟） | 较低（无需 Node/Vite 构建步骤） |

## 12.3 Cloudflare 免费层架构与关键约束

Cloudflare 免费套餐完全足够个人及小家庭日常使用，但开发时必须针对免费额度和 CPU 上限做针对性设计（每日限额于 UTC 00:00 重置）：

* Workers 免费层：每日 100,000 次请求，单次调用 CPU 时间上限 10 ms。因此静态资源必须通过 Workers Static Assets / Pages 分发；后端避免在热路径引入重型依赖或纯 Python 高消耗加密循环。  
* D1 数据库（Serverless SQLite）：每日 5,000,000 行读取、100,000 行写入、总存储 5 GB（单库上限 500 MB），免费自带 7 天 Time Travel 恢复。所有列表与统计查询必须命中索引（user\_id, date, status），严禁无索引全表扫描。  
* R2 对象存储：免费 10 GB 存储/月且免流量费（Egress），用于存储头像、随手笔记图片、知识库附件与导出备份。  
* Cron Triggers 定时任务：按分钟或每 5 分钟触发提醒扫描，结合 Web Push（VAPID）及可选 Bark 推送通知到 iPhone。

**工程提示（针对 Python Workers）：** 本地开发可使用 Python \+ FastAPI \+ SQLite 快速跑通测试；部署至 Cloudflare Python Workers 时，数据访问层通过统一的 Repository 接口切换至 D1 Binding（SQL 参数化查询）。如未来单个 Python Worker 因依赖体积逼近 10 ms CPU 限制，可将热点鉴权/静态代理拆出，或无缝迁移至免费/低价容器平台。

## 12.4 免费实用 AI 模型接口策略

为实现「零费用、稳定实用、不绑定单一厂商」，后端 AI 模块采用统一适配器（AIService），推荐按「免费主用 \+ 免费降级」组合配置：

* 首选主力：Cloudflare Workers AI（免费 10,000 Neurons/天）。与 Worker 同网调用无需额外注册 Key，官方承诺不用于训练模型；适合自然语言解析任务/日程（如 @cf/google/gemma-4-26b-a4b-it、@cf/qwen/qwen3-30b-a3b-fp8），日常约可支撑 250–300 次短对话。  
* 高质量兜底/长文本：Google Gemini API 免费层（Gemini Flash 系列）。中文理解、工作周报总结与结构化 JSON Tool Calling 能力突出，用于周报生成或 Workers AI 额度触顶时自动降级。  
* 可插拔备选：兼容 OpenAI 格式的 Groq / OpenRouter 免费模型或按量计费的 DeepSeek，仅需调整环境变量 AI\_BASE\_URL 与 AI\_MODEL 即可切换。

## 12.5 多账号注册与 iOS 端部署策略

* 多账号注册：开放 /api/v1/auth/register，默认支持通过环境变量控制 ALLOW\_REGISTRATION（true/false）与可选邀请码 INVITE\_CODE；所有业务表查询强制携带 WHERE user\_id \= ?，严防越权读写。  
* 密码哈希适配：为避免 Cloudflare 免费版 10 ms CPU 超时，优先使用平台原生 Web Crypto（PBKDF2-SHA256 / scrypt）或轻量化安全参数进行口令哈希，并配合登录失败限流保护。  
* iOS PWA 适配：完善 apple-touch-icon、apple-mobile-web-app-capable、刘海/灵动岛 safe-area 边距及底栏避让；提醒渠道同时支持 iOS 16.4+ Web Push 与可选 Bark App 推送（与 Cooking-Menu 保持一致）。  
* iOS 原生 App（Phase 5）：采用 Capacitor 封装前端构建产物生成 Xcode 工程，连接同一套 Cloudflare HTTPS API；按需接入 APNs 原生推送、Face ID/生物识别解锁与 WidgetKit 桌面小组件。构建 .ipa 可使用本地 macOS \+ Xcode 或云端 macOS CI（如 GitHub Actions / Codemagic）。

## 12.6 文档同步与仓库协作规范（对齐 Cooking-Menu）

新项目的文档同步机制与仓库协作规范与 [wang03-git/Cooking-Menu](https://github.com/wang03-git/Cooking-Menu) 仓库保持一致，确保 Codex 每次开发都能读取最新需求并留下清晰可追溯的变更记录：

* Google Docs ↔ GitHub 实时同步：复用 Cooking-Menu 的 sync/ 独立 Cloudflare Worker 模式，配置 Cron Trigger（\* \* \* \* \* 每分钟检查一次），自动将本 Google Doc 正文同步至仓库 docs/requirements.md，内嵌图片（如图 1 设计稿）自动提取保存至 docs/requirements-assets/ 并以相对路径引用，避免图片 Base64 撑爆正文上限。  
* 仓库根目录 README.md：顶部提供产品简介、模块与操作指南、PWA/iOS 安装入口及 Cloudflare 部署步骤；底部维护倒序「更新日志」，每次功能、修复、配置或文档改动均记录日期、具体改动与对使用者的影响。  
* 仓库根目录 AGENTS.md（与 Cooking-Menu 约定一致）：① 每次完成项目改动时，在同一次提交中更新根目录 README.md；② 在「更新日志」顶部新增条目，同日多次改动分别记录并保留历史条目；③ 操作步骤、配置或限制变更时同步修订 README.md 对应章节；④ 提交前核对差异与日志，仅记录实际完成的验证和部署，严禁写入密钥、密码、令牌或私人分享链接。

*个人管理工作台（Web \+ PWA \+ iOS）系统开发需求文档 v1.1 • 供 Codex 迭代开发使用*

# 13\. V1.2 实际落地架构与进度同步（2026-12-31）

**现状摘要：** 本项目已完成 Phase 0–4 主体开发并部署至 Cloudflare 生产环境，当前线上应用版本为 PWA v1.2.1（地址：[https\://assignment-management-platform.pages.dev/](https://assignment-management-platform.pages.dev/)）。本章基于仓库实际代码、配置文件与验证记录同步文档现状，便于后续 Codex 迭代与维护。

## 13.1 生产部署拓扑（实际架构）

线上采用「Pages 静态托管 \+ 双内部 Worker \+ 独立文档同步 Worker」的分层架构，两个业务 Worker 均关闭 workers.dev 与 preview\_urls，仅通过 Pages 同源 Service Binding 暴露 /api/v1/\*：

| 组件 / 服务名 | 代码入口与配置 | 核心职责 | 关键绑定与限制 |
| :---- | :---- | :---- | :---- |
| Pages 前端站点 | frontend/dist \+ pages/wrangler.jsonc | 托管 React 18 \+ Vite 6 \+ Tailwind \+ vite-plugin-pwa 静态产物与同源转发函数 pages/functions/api/\[\[path\]\].js | 绑定 API 与 WEB 两个内部服务；静态页面 0 Worker CPU 消耗 |
| Python 核心 Worker | cloud/entry.py \+ wrangler.jsonc | 处理认证、工作台聚合、任务/日程/分类/标签/提醒及七大扩展模块 API（FastAPI \+ Pydantic \+ 预计算农历 almanac） | 绑定 D1（DB）与 AUTH\_LIMIT（24 次/60s）；workers\_dev=false |
| Web 内部服务 Worker | services/index.js \+ services/wrangler.jsonc | 承接 /api/v1/(ai\|push\|files\|drafts)/\*：私有 R2 附件与头像、Cron Web Push/Bark 推送、每日轮换记录备份、AI 流式问答与 RAG、知识库草稿同步 | 绑定 D1、R2（amp-private-files）、AI、API 及 LIMIT（10 次/60s）；Cron 每分钟执行 |
| 文档同步 Worker | sync/worker.js \+ sync/wrangler.jsonc | 每分钟检查本 Google Docs 公开导出，去重后同步至 docs/requirements.md 并分离图片至 docs/requirements-assets/ | 独立 Worker amp-doc-sync，关闭公开触发入口 |
| 本地 / Docker 开发 | backend/main.py \+ docker-compose.yml | FastAPI \+ SQLAlchemy 2.0 \+ Alembic \+ SQLite \+ lunar-python，供本地调试与自动化测试 | 与云端 D1 相互独立，不自动同步数据 |

## 13.2 关键实现演进（相对 V1.1 设计的补充）

* 密码哈希方案升级：为同时保证安全性与规避 Cloudflare 免费层 10 ms CPU 超限，云端采用浏览器端 Argon2id（hash-wasm）+ 服务端 PASSWORD\_PEPPER 校验与限流；访问令牌 15 分钟内存保存，刷新会话为 30 天 Secure HttpOnly Cookie。  
* 工作台六大分类专用入口：修复了早期统一跳转任务列表的问题，工作规划、学习成长、健康管理、生活事务、财务管理与长期目标分别直达对应表单；长期目标复用项目数据并单独展示里程碑进度，自定义或改名分类可选择对应模块。  
* 排程冲突检查与农历预计算：在线保存日程、跨日任务、拖放排程、学习排程与 AI 日程确认均检查拟定时段及 2–52 次重复实例是否重叠；云端通过 backend/build\_calendar.py 构建时预计算农历数据（almanac），避免 Worker 运行时引入重型 lunar-python。  
* 知识库草稿与全文问答：新增 kb\_drafts 表（services/drafts.sql），停止输入约 1.2 秒后自动同步草稿并处理跨设备版本冲突；AI 问答对全部未删除资料按 650 字分段（重叠 100 字），关键词/中文双字筛出 8 段并结合向量重排返回最多 3 段来源（向量不可用时降级为关键词排序）。  
* 扩展数据库表（services/schema.sql）：已落地 push\_subscriptions、push\_log、ai\_history 及任务完成/学习/健康/财务按日索引，支撑 Web Push 去重推送、多轮 AI 对话历史与按账号统计查询。  
* 离线同步与安全更新（PWA v1.2.1）：前端使用 idb-keyval 在 IndexedDB 按账号缓存工作台、任务与日程，支持断网新建/勾选任务与冲突选择；通过不进预缓存的 /version.json 与 frontend/releases.json 实现打开/切回前台/联网/每 30 分钟自动检查新版，弹窗或登录框有未保存输入时暂缓刷新。  
* 主题可读性、附件与备份：提供包含深色模式在内的三套主题并通过 axe 正文对比度自动审计；支持记录附件（单记录最多 50 个、单个 \<= 20 MB，PNG/JPEG/WebP/PDF）与 2 MB 内头像存入私有 R2；每日按星期轮换 7 份业务数据快照写入 R2，并保留JSON/Markdown 前端导出与 ./cloud/backup.sh 全库备份脚本。  
* GitHub Actions CI/CD：.github/workflows/workbench.yml 对代码推送/PR 自动运行 ./cloud/check.sh（仅改 Markdown 或 docs 时跳过），main 分支通过测试后自动发布至受限 production 环境并校验线上版本、首页与健康检查接口。

## 13.3 阶段完成度与当前验证状态

| 阶段 | 状态 | 主要交付内容与实际验证 |
| :---- | :---- | :---- |
| Phase 0：工程脚手架 | 已完成 | Monorepo 目录（backend/frontend/cloud/services/pages/sync）、Docker Compose、Alembic 迁移、CI/CD 流水线 |
| Phase 1：核心工作台 | 已完成 | 多账号邀请码注册登录、任务/日程/分类/标签/提醒、预计算农历、KPI、时间轴、月历、周完成率与拖拽排程 |
| Phase 2：七大扩展模块 | 已完成 | 项目、学习、健康、生活、财务（整数分 \+ CSV 导入导出）、知识库（Markdown/草稿/附件）、复盘与跨模块标签筛选 |
| Phase 3：PWA 与推送 | 已上线（待真机验收） | IndexedDB 离线缓存与写队列、安全热更新（v1.2.1）、Cron Web Push 与可选 Bark 推送；iPhone 17 模拟器已验证添加主屏并启动，桌面 Chrome 已收到推送 |
| Phase 4：AI 助手与 RAG | 已上线 | Workers AI 主用 \+ 可选 Gemini/兼容接口降级、自然语言待确认卡片、资料分段向量重排问答、周报/复盘生成与模板兜底 |
| Phase 5：iOS 原生 App | 待启动 | 当前仍以 iOS Safari PWA 为主，后续按需引入 Capacitor 封装 Xcode 工程、APNs 与 Face ID |

## 13.4 待办事项与已知边界

* iPhone 真机验收：已完成模拟器与桌面 Chrome 测试，但尚待 iPhone 真机安装 PWA 与锁屏通知送达验收。  
* AI 资料检索边界：当前仅索引资料标题与正文文本，PDF 与图片内容暂不参与 RAG 检索；资料量持续增长时需关注 D1 查询行数额度。  
* 容量与恢复演练：尚未执行免费层高并发上限压测、大规模附件导出内存测试及 7 日连续备份恢复演练。  
* 外部模型与原生端：Gemini/Ollama 等外部模型接口默认未启用（需按需配置 Wrangler Secret）；Bark 推送仅完成模拟验证；Phase 5 Capacitor iOS 原生封装尚未启动。

*个人管理工作台（Web \+ PWA \+ iOS）系统开发需求文档 v1.2 • 已同步线上 PWA v1.2.1 现状*

# 14\. V1.3 系统审计、参考界面总结与页面功能优化方案（2027-01-02）

本章基于对仓库 `Assignment-Management-Platform`（线上 PWA v1.2.1）的源码审计，以及 9 张新增参考界面截图（IMG\_8831、IMG\_8824–IMG\_8830、IMG\_8809）的系统拆解，沉淀当前系统的问题清单、解决方案、参考页面总结与 V1.3 优化落地规范。所有改动方案均须遵守现有 Cloudflare 免费层约束（Worker CPU \<= 10ms、D1 索引优先、R2 私有存储、零额外付费资源）。

## 14.1 系统源码审计：问题清单与解决方案

经核对 `frontend/src/`、`cloud/entry.py`、`services/`、`sync/worker.js` 与 `README.md`，共识别出 8 大类实质性问题：

| 编号 | 严重度 | 所属模块 / 文件 | 问题描述（已核实） | 解决方案与验收标准 |
| :---- | :---- | :---- | :---- | :---- |
| `AUD-01` | 高 | AI RAG 检索（`services/assistant.jsretrieve()`） | 使用 `kb CROSS JOIN offsets`（最多 36 行偏移）与 `instr(lower(...))` 全表扫描，资料量增大时单次问答会导致 D1 读取行数激增，易逼近免费层 500 万读/天上限；同时 PDF/图片附件不参与检索。 | 短期引入 `kb_chunks` 分段倒排/关键词索引表（写入/编辑时异步分段，查询仅读命中段），并限制扫描上限与缓存热门查询；中期对上传 PDF 增加可选文本提取存入独立摘要字段参与检索。 |
| `AUD-02` | 中 | AI 助手前端与口径（`frontend/src/Assistant.tsx`） | 提示文案仍写死「将检索最近 40 篇资料并发送相关片段」，与后端全量未删除资料分段检索实现不一致；`report()` 生成周报时全量拉取 `all("tasks")`、`all("projects")`、`all("learning")`、`all("health_logs")` 与 `finance`，客户端与 D1 开销大；`proposal()` 解析 JSON 失败时直接抛错，缺少容错修正 UI。 | 统一更新提示文案与实际逻辑一致；为 `tasks`/`learning`/`health_logs`/`finance` 增加按周期起止日期筛选的后端参数并在 `report()` 中按需调用；增强 `proposal()` JSON 容错提取并支持失败时展示可编辑草稿表单。 |
| `AUD-03` | 中 | 任务管理看板与列表查询（`frontend/src/main.tsx`、`cloud/entry.py`） | 看板模式仅渲染当前分页 `items`（最多 50 条），无法真实反映各状态全量计数，也不支持拖拽卡片跨列变更状态；`listing` 接口对 `q` 使用 `instr(lower(...))`、对 `tag` 使用 `json_each(tags)`，缺少分页总数与按逾期/当日/本周快捷过滤参数。 | 看板模式增加按状态/时间范围（全部/当日/本周/已逾期）的轻量筛选接口与头部总数统计，接入指针/拖放改状态交互；任务卡片展示所属项目、预估时长与逾期高亮。 |
| `AUD-04` | 中 | 交互弹窗与编辑安全（`main.tsx`、`Modules.tsx`、`Editor.tsx`、`offline.ts`） | 离线同步冲突（`offline.tsreplay()`）、拖拽排程（`main.tsxschedule()`）、记录删除/CSV 导入/学习排程（`Modules.tsx`）仍依赖浏览器原生 `confirm()` / `prompt()`，在 iOS PWA 中体验割裂且易误触；`Editor.tsx` 缺少未保存更改关闭确认（ESC/遮罩点击可能丢失编辑内容）。 | 封装统一的站内确认弹窗（ConfirmDialog）与时间选择弹窗替代全部原生 `confirm()` / `prompt()`；`Editor.tsx` 增加 dirty 状态检测，有未保存内容关闭时给予确认提示。 |
| `AUD-05` | 中 | 离线能力边界（`frontend/src/offline.ts`） | 当前离线仅支持查看最近缓存、新建任务和切换任务完成状态，尚不支持离线编辑任务字段、新建随手笔记或离线使用专注番茄钟。 | 逐步扩展离线写队列支持笔记草稿与专注计时记录暂存，联网后批量重放；在顶部/状态栏提供清晰的「待同步 N 条」与手动重试按钮（替代仅靠 `location.reload()`）。 |
| `AUD-06` | 中 | 文档同步 Worker 日志膨胀（`sync/worker.js`、`README.md`） | `logUpdate()` 每次同步都在 `README.md` 更新日志顶部无条件新增一条 `在线需求文档同步`，导致仅 2026-12-31 当天就产生 8 条重复记录（累计 11+ 条），严重降低更新日志可读性。 | 修改 `sync/worker.js` 的 `logUpdate()`：若最新一条日志已是当日的「在线需求文档同步」，则原地合并/更新计数与时间戳而非新增条目；顺带清理历史连续重复条目。 |
| `AUD-07` | 中 | 前端代码结构与可维护性（`frontend/src/`） | `main.tsx`（约 40 KB）与 `Modules.tsx`（约 40 KB）体量过大，多页面逻辑、视图组件与业务工具耦合在同一文件内，不利于后续功能扩展、按需拆包与单测。 | 按路由模块渐进式拆分为 `pages/`（Dashboard/Tasks/Calendar/Projects/Knowledge/Reviews/Stats 等）与 `components/`（Pomodoro/QuickCapture/ConfirmDialog/Charts 等），保持现有构建与路由兼容。 |
| `AUD-08` | 低 | 服务链路延迟与验收缺口（`services/index.js`、`cloud/entry.py`） | `services/index.js` 每次请求均需跨 Worker 调用 `env.API.fetch("/api/v1/me")` 鉴权，增加额外耗时与 Worker 调用次数；目前尚未完成 iPhone 真机锁屏推送验收、7 日 R2 备份恢复演练与免费层并发压测。 | 评估在内部 Worker 间共享轻量化 JWT 校验（保留会话撤销检查）；补充真机安装/推送验收清单与季度级 R2 备份恢复演练步骤。 |

## 14.2 参考界面图片系统页面总结

本轮共收集并拆解 9 张参考界面截图，涵盖三种互补的产品视觉与信息架构方案：

| 参考系列 | 对应图片 | 定位与视觉风格 | 核心页面与可借鉴亮点 |
| :---- | :---- | :---- | :---- |
| A. 粉白柔和 AI 工作台 | `IMG_8831.JPG` | 左侧固定导航 \+ 高信息密度粉白卡片仪表盘（与现网 Soft Rose 高度契合） | 顶部全局搜索与通知栏；欢迎横幅内置 AI 助手「3 项重点任务建议」直达；5 项 KPI 卡（待办/进行中项目/周完成率/今日安排/累计成就分）；本周完成情况环形图叠加周目标进度条；**快捷收集四宫格**（灵感笔记/网页收藏/资料上传/图片摘录）；知识库文件夹计数卡；工作复盘卡；**运营数据概览折线图**；**今日成就总结**（当日积分明细 \+ 今日亮点 \+ 明日建议）。 |
| B. 「桃序 · 猫咪花园」完整多页原型 | `IMG_8824.JPG`、`IMG_8825.JPG`（工作台）、`IMG_8826.JPG`（任务）、`IMG_8827.JPG`（项目）、`IMG_8828.JPG`（日程）、`IMG_8829.JPG`（知识库）、`IMG_8830.JPG`（统计） | 顶部单行导航（含 `⌘K` 全局搜索）+ 温暖治愈插画 \+ 轻游戏化成长激励体系 | **工作台**：治愈系主题横幅（完成任务开花、花历/花卡）+ 自然语言快速输入栏 \+ 4 快捷芯片（智能排程/任务看板/专注设置/生成周报）+ 今日清单（重点/全部/已完成）+ **专注小屋（25:00 番茄钟 \+ 今日专注时长）** \+ 成长记录（Lv.7 / 积分升级进度）+ 5 KPI 迷你趋势图（Sparkline）。**任务管理**：看板/列表切换 \+ 全部/当日/本周/已逾期筛选 \+ 项目/优先级/状态多维筛选 \+ 共 N 项与剩余预估总时长统计 \+ 卡片内直接切换状态/排期/启动专注。**项目管理**：状态 Tab（全部/推进中/收尾中/未开始/已完成）+ 3×2 卡片网格 \+ 进度条、倒计时、关联任务数与 `+新任务` 快捷按钮。**日程安排**：智能排程 \+ 导出日历 \+ 周/月切换条（圆点区分日程与待办）+ 时间轴右侧专注计时 \+ 底部「当日待办」协同面板。**知识库**：顶部快捷收集 4 入口 \+ 分类 Tab \+ 收藏夹 \+ 列表星标收藏。**数据统计**：独立统计页，近 7/30 天切换、运营数据录入与折线图、本周目标环形图（支持修改目标）、今日成就总结与积分明细。 |
| C. 「WORKMATE」玻璃拟态智能平台 | `IMG_8809.PNG` | 分组侧栏 \+ 玻璃拟态高对比度工作枢纽 | **侧栏分组架构**（工作枢纽 / 信息与知识 / 成长与协作 / 系统与设置）降低导航认知负荷；工作台将日程与月历并排；**多模态快速收集**（语音速记/拍照录入/文本摘录/AI 整理）；工作复盘支持今日/本周/本月 Tab 原地切换；内容运营与业务数据概览看板。 |

## 14.3 页面与功能优化方案（V1.3 演进蓝图）

结合当前系统架构优势（React \+ Vite PWA、FastAPI/D1/R2、Workers AI）与上述参考图亮点，按「核心体验闭环优先、轻游戏化激励增效、独立统计与全局搜索补齐」制定优化方案：

### 14.3.1 导航与全局框架优化

* **左侧导航分组重构（借鉴 WORKMATE）**：保留左侧栏布局（移动端仍为底部 5 Tab \+ 更多抽屉），将现有 11 个平铺模块归为 4 组，减少视觉扫描成本：  
  * **1\. 工作枢纽**：工作台、任务管理、日程日历、项目管理  
  * **2\. 知识与记录**：资料知识库（含快捷收集与星标收藏夹）、学习成长、健康管理、生活记录  
  * **3\. 洞察与成长**：数据统计（新增独立页面）、复盘总结、财务管理  
  * **4\. 智能与系统**：AI 助手、个人设置  
* **全局命令搜索（⌘K / Ctrl+K）**：在顶部栏增加全局搜索入口，支持跨任务、日程、项目、知识库资料一键检索与直达（前端防抖 \+ 后端限定返回上限以保护 D1 额度）。  
* **视觉风格保持兼容**：默认保留现有「樱花粉 Soft Rose」主题并兼容「海蓝」「深色」三套主题，通过 `tokens.css` 变量新增轻量化 Sparkline 趋势色与成长积分强调色，不引入重型图片资源以保障 PWA 首屏 FCP。

### 14.3.2 分页面优化规范

6. **工作台（Dashboard）**：  
   * **顶部智能快速录入条**：融合参考图 B 的自然语言输入栏，用户输入「下午 3 点开需求会」或「记一笔午餐 28 元」，可一键唤起 AI 助手「快速录入」并弹出待确认卡片。  
   * **KPI 卡片升级为 4–5 项并支持迷你趋势线（Sparkline）**：增加「本周目标完成率」与可选「今日专注时长 / 累计成就分」；点击任一 KPI 直接跳转对应筛选列表。  
   * **新增「今日重点任务」与「专注小屋（番茄钟）」双栏卡片**：提供 25 分钟/自定义专注倒计时，支持关联当前任务、暂停/重置、完成后自动累加当日专注时长并写入 `focus_sessions`（可选联动健康/学习统计）。  
   * **新增「快捷收集」四宫格**：灵感笔记、网页收藏、资料上传、图片摘录（复用现有 `life`/`kb` 与 R2 私有上传接口，减少新建入口层级）。  
   * **AI 建议横幅与今日成就总结**：基于真实待办/逾期/到期提醒动态生成 1–3 条重点建议（零幻觉规则引擎优先，按需调用 AI），并在工作台底部提供精简版「今日成就总结」（完成任务、专注时长、推进项目）。  
7. **任务管理（Tasks）**：  
   * **时间维快捷筛选**：新增「全部 / 当日 / 本周 / 已逾期」快捷筛选 Tab，配合项目、优先级（高/中/低/P1–P4）、状态下拉筛选。  
   * **统计摘要行**：顶部展示当前筛选下的「共 N 项 · 剩余预估 X 小时 Y 分钟」。  
   * **看板增强**：支持三栏（待处理 / 进行中 / 已完成，可选展开已取消/待安排）卡片拖拽切换状态，卡片内提供快速排期、状态下拉与「开始专注」按钮；移除对当前 50 条分页的单一依赖，提供看板分组总数。  
8. **项目管理（Projects）**：  
   * **状态筛选 Tab**：全部 / 进行中（推进中）/ 收尾中（里程碑\>=80%）/ 未开始（暂停）/ 已完成 / 归档。  
   * **3 列卡片网格升级**：统一展示项目图标、状态徽章、一句话目标、可视化进度条（优先联动关联任务完成率，无任务时用里程碑进度）、截止日期倒计时、关联任务数，以及 `+新任务`、`项目详情` 快捷入口。  
9. **日程日历（Calendar）**：  
   * **周/月切换日期条增强**：以不同颜色圆点清晰区分「日程（时间块）」与「待办（任务截止）」。  
   * **时间轴与当日待办联动**：时间轴项右侧增加「专注计时」快捷按钮；日视图/周视图下方固定展示「当日待办」列表（显示预估时长、所属项目与优先级），方便一键排入时段。  
   * **冲突检测与导出保留**：保留现有跨日/重复日程冲突检查与 `.ics` 导出，替换原生弹窗为统一站内 ConfirmDialog。  
10. **资料知识库（Knowledge Base）**：  
    * **顶部快捷收集栏**：灵感笔记、网页收藏、资料上传、图片摘录四按钮直达对应创建模式。  
    * **分类 Tab 与收藏夹**：除原有分层文件夹筛选外，增加顶层「全部 / 工作方法论 / 项目文档 / 会议纪要 / 行业与市场资料」快捷标签及「星标收藏（`is_starred`）」开关与收藏夹视图。  
11. **数据统计与复盘总结（Stats & Reviews）**：  
    * **新增独立「数据统计」页面**：承接近 7 天 / 近 30 天切换、本周目标完成率环形图（支持在线修改每周目标任务数）、专注时长趋势、任务完成趋势、可选「自定义运营数据录入」（浏览量/转化率/报名数等用户手动追踪指标）以及「今日成就总结与积分明细」。  
    * **复盘页面增强**：新增「今日 / 本周 / 本月」周期 Tab 一键切换，保留真实数据汇总、AI 润色与 Markdown 导出。  
12. **成长与积分激励体系（轻游戏化，可选开关）**：为避免干扰纯效率用户，在个人设置中提供「显示花园/积分激励」开关。开启后，完成任务、推进项目里程碑、专注满 25 分钟、归档复盘可自动累积成长积分（Lv.1 → Lv.N），并在工作台与统计页展示等级进度、积分明细与简洁的「今日亮点 / 明日建议」。

## 14.4 数据模型与接口扩展建议（向后兼容）

所有新增字段与表均为可选扩展，需兼容现有 D1 生产库，遵循 `user_id` 隔离与索引优先原则：

| 表名 / 变更项 | 用途 | 核心字段（增量） |
| :---- | :---- | :---- |
| `tasks`（扩展字段） | 预估时长、重点标记与项目外键直连 | `estimated_min INTEGER DEFAULT 0`、`is_focus INTEGER DEFAULT 0`、`project_id TEXT`（保留原 `links` 兼容） |
| `kb`（扩展字段） | 星标收藏与快速过滤 | `is_starred INTEGER DEFAULT 0` |
| `kb_chunks`（新表） | 替代 `CROSS JOIN` 的轻量 RAG 分段索引 | `id, user_id, kb_id, pos, content, updated_at`（索引：`user_id, kb_id`） |
| `focus_sessions`（新表） | 番茄钟专注计时记录与统计 | `id, user_id, task_id, event_id, duration_min, entry_date, completed_at`（索引：`user_id, entry_date`） |
| `user_goals` / `users`（扩展） | 每周目标任务数与成长积分配置 | `weekly_target INTEGER DEFAULT 20`、`gamification_enabled INTEGER DEFAULT 1` |
| `point_logs`（新表） | 今日成就积分明细与等级计算 | `id, user_id, source_type, source_id, points, reason, entry_date, created_at`（索引：`user_id, entry_date`） |
| `custom_metrics`（新表，P2 可选） | 个人运营/业务自定义指标追踪 | `id, user_id, metric_name, metric_value, unit, entry_date, created_at`（索引：`user_id, entry_date`） |

对应新增/增强 API：

* `GET /api/v1/search?q=...`：跨任务/日程/项目/知识库轻量全局搜索（每类上限 5–8 条）。  
* `GET /api/v1/stats/overview?range=7d|30d&date=YYYY-MM-DD`：数据统计页聚合接口（完成趋势、专注时长、目标完成率、积分明细）。  
* `POST /api/v1/focus` / `GET /api/v1/focus?date=...`：记录与查询番茄钟专注会话。  
* `PATCH /api/v1/kb/{id}`（支持 `is_starred`）及 `GET /api/v1/kb?starred=true`。  
* `GET /api/v1/tasks` 增强筛选参数：`scope=today|week|overdue`、`project_id`、`priority`、`is_focus`。

## 14.5 分阶段实施计划与优先级（V1.3 Roadmap）

| 迭代阶段 | 优先级 | 范围 | 验收标准 |
| :---- | :---- | :---- | :---- |
| **V1.3.1：审计修复与体验去噪** | P0 | 修复 `sync/worker.js` 日志去重并清理重复历史（AUD-06）；修正 `Assistant.tsx` RAG 文案、周期按需拉取与 JSON 容错（AUD-02）；替换全局原生 `confirm`/`prompt` 为 ConfirmDialog 并加未保存关闭保护（AUD-04）；`kb_chunks` 替代 `CROSS JOIN` 降低 D1 读消耗（AUD-01）。 | 同步 Worker 连续跑多次不再重复写当日日志；AI 问答 D1 读取行数显著下降；全站核心操作无原生 `confirm`/`prompt` 弹窗。 |
| **V1.3.2：导航分组、快捷收集与看板增强** | P1 | 左侧导航 4 大分组重构 \+ `⌘K` 全局搜索；知识库顶部快捷收集 4 入口与星标收藏；任务管理增加当日/本周/逾期筛选、预估时长汇总与看板拖拽换列（AUD-03）；项目管理 3×2 卡片网格升级；工作台增加自然语言快捷录入条。 | 三套主题通过对比度检查；桌面与 390px 移动布局无横向溢出；看板拖拽与星标刷新持久化。 |
| **V1.3.3：专注小屋、独立统计页与轻游戏化** | P1 | 新增 `focus_sessions` 与 25 分钟番茄钟专注小屋；新增独立「数据统计」页（7/30 天切换、周目标修改、专注与完成趋势）；新增可选开启的「成长积分/成就总结」模块（`point_logs`）；渐进拆分 `main.tsx` / `Modules.tsx`（AUD-07）。 | 番茄钟完成自动记录当日专注时长并加分；关闭激励开关后界面简洁无干扰；构建产物体积与 FCP 不劣于 V1.2.1。 |
| **V1.3.4：运营自定义指标与真机验收** | P2 | 新增个人运营/业务自定义指标录入与折线图（可选开关）；完成 iPhone 真机 PWA 安装与锁屏推送验收、R2 7 日备份恢复演练与免费层并发压测（AUD-08）；评估 Capacitor iOS 原生封装启动条件。 | 真机推送送达率验证记录归档；R2 快照恢复到新测试库校验通过。 |

*个人管理工作台（Web \+ PWA \+ iOS）系统开发需求文档 v1.3 • 已补充系统审计、参考界面拆解与优化演进方案*

[image1]: requirements-assets/3e558db5e98a678a321985c956d23d0d7fa434d2a23f8f205d55b934a93891a0.png