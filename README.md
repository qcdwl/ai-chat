# AI问答 · AI 问答与 AI 绘画工作台

一个开箱可用的 **多用户 AI 工作台**：多模型流式对话 + AI 绘画（含参考图、比例尺寸、批量生成）+ 邮箱账号体系 + 历史记录 + 完整管理后台。

前端 React 19，后端 NestJS 10，对话与绘画全部走**服务端代理**（API Key 只存在服务端），前端不接触任何密钥。

> 线上演示：<https://dcny6p4ab417.doubaoapps.com/app/app_17mkkzghrqe>
> 管理后台：同上地址 + `/admin`

---

## 目录

- [项目介绍](#项目介绍)
- [网站实际效果截图](#网站实际效果截图)
- [主要功能](#主要功能)
- [技术栈](#技术栈)
- [项目结构](#项目结构)
- [运行环境说明（务必先读）](#运行环境说明务必先读)
- [本地安装](#本地安装)
- [环境变量配置](#环境变量配置)
- [AI 模型 API 配置](#ai-模型-api-配置)
- [AI 绘画接口配置](#ai-绘画接口配置)
- [启动项目](#启动项目)
- [首次使用与管理员初始化](#首次使用与管理员初始化)
- [常见问题](#常见问题)
- [安全说明](#安全说明)
- [更新与维护](#更新与维护)

---

## 项目介绍

「AI问答」是一个**双能力**的 AI 站点：

- **AI 问答**：类 ChatGPT 的对话界面，支持多模型即时切换、SSE 流式输出、停止生成、重新生成、编辑后重问、历史会话管理，Markdown / 代码高亮 / 数学公式完整渲染。
- **AI 绘画**：提示词 + 参考图 + 比例 / 尺寸（1K / 2K / 4K）/ 生成数量，后台任务化生成并展示实时进度，作品自动持久化（上游图片链接只有约 2 小时有效期，服务端会下载后转存），历史作品网格浏览，全屏纯图灯箱查看。

面向运营侧还提供**管理后台**：服务商与模型管理、额度与并发控制、网站与 SEO 设置、SMTP 邮件、API 调用日志、系统错误日志。

不含充值 / 积分 / 会员 / 支付，但用户、模型、额度、调用日志分表独立，方便后续扩展。

---

## 网站实际效果截图

> 为避免仓库体积膨胀，截图**不随仓库提供**。按 [`screenshots/README.md`](screenshots/README.md) 的说明截两张放进 `screenshots/` 目录即可；放好后取消下面两行注释，GitHub 上就会自动展示。

<!-- 放入截图后取消注释
![AI 问答](screenshots/chat.png)
![AI 绘画](screenshots/drawing.png)
-->

| 文件 | 说明 | 用途 |
| --- | --- | --- |
| `screenshots/chat.png` | AI 问答页：左侧会话列表、右侧对话、顶部模型切换 | 展示核心对话体验 |
| `screenshots/drawing.png` | AI 绘画页：提示词、比例 / 尺寸 / 数量、历史作品网格 | 展示绘画能力 |

也可以直接打开线上站点看实际效果：<https://dcny6p4ab417.doubaoapps.com/app/app_17mkkzghrqe>

---

## 主要功能

### AI 问答

- 多模型切换：选择器展示**全部已启用**的对话模型，选择结果记在 `localStorage`，下次进入自动恢复
- 流式输出：`application/x-ndjson`（`meta` → `delta`×N → `done`/`error`），逐字上屏
- 停止生成：客户端断开后服务端中止上游并把已生成内容保存为 `stopped`，不丢内容
- 重新生成、编辑上一条消息后重问
- 会话管理：新建、重命名、删除、按标题搜索、按更新时间排序
- 渲染：`react-markdown` + GFM 表格 + KaTeX 公式 + 代码高亮 + 一键复制

### AI 绘画

- 提示词输入、参考图上传（数量上限由模型配置决定）
- 比例（1:1 / 3:4 / 4:3 / 9:16 / 16:9 等）与尺寸档位（1K / 2K / 4K）
- 一次生成多张，任务进度实时显示
- 作品持久化：上游临时链接下载后转存，避免 2 小时后失效
- **真实尺寸回显**：读取生成图实际宽高入库，与所选档位不一致时明确提示
- 历史作品网格 + 悬停操作（下载 / 复制提示词 / 再次生成 / 删除）
- **全屏纯图灯箱**（`client/src/components/ImageLightbox.tsx`）：
  - 画面只有图片，无标题、无工具条、无按钮、无信息
  - 普通滚轮 = 上一张 / 下一张（首尾循环，淡入淡出），键盘 `←` `→` 同效
  - `Ctrl + 滚轮` = 以鼠标位置为中心缩放（100%–800%），不按 Ctrl 绝不缩放
  - 放大后按住左键拖拽平移，双击复位，`Esc` / 点击黑色空白关闭
  - 加载策略：先用 `w_640` 缩略图立即铺满 → 后台加载 `w_1920` WebP 展示图 → 淡入替换；原图仅用于下载；当前图加载完预加载相邻图

### 账号与权限

- 邮箱注册 / 登录 / 忘记密码（重置码走邮件）
- 密码 `crypto.scrypt` 加盐哈希；业务 JWT 走 `X-App-Auth-Token`，有效期 30 天，改密后旧 token 立即失效
- 首个注册账号自动成为管理员（无需验证码）
- 登录失败按邮箱计数，超限锁定
- 个人中心：资料、头像、修改密码

### 管理后台 `/admin`

| 模块 | 能力 |
| --- | --- |
| 概览 | 用户数、对话数、作品数、今日用量、成本估算、错误概览 |
| API 与模型 | 服务商 CRUD（DeepSeek / GRSAI，Base URL、超时、Key）、模型 CRUD、启用 / 默认 / 排序、连接测试 |
| 使用额度 | 每日问答 / 绘画次数、单用户额度、单模型限额、全站每日调用上限、每日成本上限、并发上限 |
| 网站设置 | 站点名、Logo、Favicon、欢迎语、快捷提示词、公告、默认主题、注册开关、邮箱验证开关、功能总开关、维护模式、联系方式 |
| SEO 设置 | 标题 / 描述 / 关键词 / 分享卡片，自动输出 `robots.txt`、`sitemap.xml` |
| 系统设置 | SMTP 配置与测试发信、API 调用日志、系统错误日志 |
| 用户管理 | 列表、搜索、角色、禁用、额度单独调整 |

### 额度与限流（服务端强制执行）

- 默认：每用户每日 **20 次问答 / 2 张绘画**；全站每日 API 调用 2000 次、预计成本 50 元、并发 3
- 按北京时间自然日统计，扣减用 `INSERT ... ON CONFLICT DO UPDATE ... WHERE` 原子完成；失败且无内容时自动退款
- **管理员不受次数限制**：跳过每日上限、单用户额度、单模型限额、全站调用与成本上限、并发限制，直接消耗 token；用量与调用日志照常记录

---

## 技术栈

**前端**

- React 19 + TypeScript 5.9 + Vite
- Tailwind CSS 4 + shadcn/ui + lucide-react（线性图标，无 Emoji）
- `@tanstack/react-query`（数据）、`react-router-dom` v7（路由，非首页懒加载）
- `react-markdown` + `remark-gfm` / `remark-math` + `rehype-katex` / `rehype-highlight`

**后端**

- NestJS 10 + Drizzle ORM 0.45 + PostgreSQL
- `nodemailer`（SMTP，密码 AES-256-GCM 加密入库）
- 上游对接：OpenAI 兼容 SSE 对话（DeepSeek / GRSAI）、GRSAI 图片生成三种接口风格

**运行时**

- 基于「妙搭 / Lark aPaaS」全栈模板 `@lark-apaas/fullstack-nestjs-core`，数据库连接与文件存储由平台注入（详见下一节）

---

## 项目结构

```
ai-chat/
├── client/                     # 前端（React + Vite）
│   ├── index.html
│   ├── public/                 # favicon.svg / robots.txt / sitemap.xml
│   └── src/
│       ├── api/                # 接口封装：auth / chat / ai / admin / site
│       ├── components/
│       │   ├── chat/           # ChatComposer、ChatMessageView、MarkdownContent
│       │   ├── layout/         # AppLayout、SidebarContent、ConversationList、ModelSelector、UserMenu
│       │   ├── ui/             # shadcn/ui 组件库
│       │   ├── business-ui/    # 业务组件（表格、选择器等）
│       │   └── ImageLightbox.tsx   # 全屏纯图灯箱
│       ├── contexts/           # Auth / SiteConfig / Theme
│       ├── hooks/
│       ├── lib/                # api-client（统一注入鉴权头）、错误处理
│       ├── pages/
│       │   ├── chat/           # AI 问答
│       │   ├── draw/           # AI 绘画
│       │   ├── auth/           # 登录 / 注册 / 忘记密码
│       │   ├── settings/       # 个人中心
│       │   └── admin/          # 管理后台 8 个页面
│       ├── app.tsx             # Provider + 路由
│       └── index.css           # 主题变量
├── server/                     # 后端（NestJS）
│   ├── main.ts                 # 入口（configureApp + 视图引擎）
│   ├── app.module.ts           # 模块装配（PlatformModule 必须在最前，ViewModule 最后）
│   ├── common/                 # 过滤器、拦截器、加解密、图片尺寸工具
│   ├── database/schema.ts      # 自动生成的 Drizzle 表定义（勿手改）
│   └── modules/
│       ├── settings/           # 全局配置读写 + robots/sitemap
│       ├── mail/               # SMTP 发信
│       ├── auth/               # 自建账号体系、JWT 守卫
│       ├── ai/                 # models / upstream / chat / image / usage / logs
│       ├── admin/              # 后台聚合接口
│       └── view/               # 前端路由兜底
├── shared/
│   ├── api.interface.ts        # 前后端共享类型
│   └── image-dimensions.ts     # 比例 + 尺寸档位 → 精确像素映射
├── scripts/                    # dev / build / lint / 提交检查脚本
├── docs/
│   ├── installation.md         # 安装与启动详解
│   └── configuration.md        # 环境变量与服务商配置详解
├── screenshots/
├── .env.example                # 环境变量样例
├── .gitignore
├── package.json
├── vite.config.ts
├── tailwind.config.ts
├── tsconfig*.json
├── AGENTS.md                   # 研发规范与实现约定（含大量踩坑记录，强烈建议阅读）
└── README.md
```

---

## 运行环境说明（务必先读）

本项目由「妙搭（Lark aPaaS）全栈模板」生成，**不是那种 `npm install` 完就能完全离线独立运行的纯本地项目**。请先看清边界：

| 能力 | 来源 | 能否离线自建 |
| --- | --- | --- |
| 前端构建、类型检查、Lint | 本地 Node | ✅ 完全可以 |
| `npm install`（含 `@lark-apaas/*` 包） | npm 公共镜像 | ✅ 可以，包是公开的 |
| 应用 PostgreSQL 连接 | 平台注入 `PG_DATABASE` | ⚠️ 需自备 PostgreSQL 并替换注入方式 |
| 图片持久化存储 `FileService` | 平台运行时 | ⚠️ 需自行替换为对象存储 / 本地磁盘实现 |
| 平台身份（`LARK_APP_ID` 等） | 平台运行时 | ⚠️ 仅平台内有效 |

结论：

1. **想在平台上跑（推荐）**：在妙搭里打开该应用（或按 [AI问答工作台-复刻指令] 重新生成同款），`npm run dev` 会自动 `lark-cli apps +env-pull` 拉取平台凭证到 `.env.local`，前后端一次起来，所有功能可用。
2. **想在自己服务器跑**：需要自建 PostgreSQL 并把 `server/modules/ai/*.service.ts` 里的 `PG_DATABASE` 注入换成自己的 Drizzle 连接；同时把 `FileService` 换成自建存储。**这部分需要改代码，不是改个环境变量就行**。

> 所以：下载源码 ≠ 立刻拥有一个能对话的站点。你还需要 **一个 PostgreSQL、一套文件存储、以及至少一家 AI 服务商的 API Key**。
>
> 实测佐证：在没有任何平台环境变量的纯本地环境执行 `nest start`，会直接抛
> `平台模式需要基础域名，请设置环境变量 FORCE_AUTHN_INNERAPI_DOMAIN` 并退出。
> 这不是配置漏填，而是必须由平台注入的运行环境。

---

## 本地安装

**前置条件**

- Node.js **≥ 22.18**（`package.json` 的 `engines` 要求）
- npm ≥ 10
- 平台路线还需：已安装 `lark-cli` 并对目标应用有开发权限

```bash
# 1. 克隆
git clone https://github.com/qcdwl/ai-chat.git
cd ai-chat

# 2. 安装依赖（会自动执行 postinstall）
npm install

# 3. 复制环境变量
#    Windows
copy .env.example .env
#    macOS / Linux
cp .env.example .env

# 4. 启动开发环境（前端 8080 + 后端 3000）
npm run dev
```

- 前端：<http://localhost:8080>
- 后端 API：<http://localhost:3000/api>

`npm run dev` 内部走 `scripts/dev.sh`（沙箱内）或 `scripts/dev-local.js`（本地），会尝试 `env pull` → 同步 skills → 并发拉起 `dev:server` + `dev:client`。

**其他常用命令**

```bash
npm run build          # 生产构建（server + client）
npm run start          # 以生产模式启动
npm run type:check     # 前后端 TS 类型检查
npm run lint           # 代码检查
```

更细的步骤和排错见 [`docs/installation.md`](docs/installation.md)。

---

## 环境变量配置

所有变量见 [`.env.example`](.env.example)。实际只需关注少数几个：

| 变量 | 默认 | 说明 |
| --- | --- | --- |
| `SERVER_HOST` / `SERVER_PORT` | `localhost` / `3000` | 后端监听地址与端口 |
| `CLIENT_DEV_PORT` | `8080` | 前端开发服务器端口 |
| `CLIENT_BASE_PATH` | `/` | 站点部署在子路径时填写 |
| `LOG_DIR` | `./logs` | 日志目录 |
| `LOG_REQUEST_BODY` / `LOG_RESPONSE_BODY` | `true` | 是否记录请求 / 响应体（生产建议关闭） |
| `PG_DATABASE` | 平台注入 | PostgreSQL 连接串 |
| `LARK_APP_ID` / `LARK_APP_SECRET` | 平台注入 | 平台应用身份 |

> 🔐 **AI 服务商的 API Key 不写在环境变量里**。统一在管理后台填写，AES-256-GCM 加密后入库，接口只返回脱敏值（如 `sk-****abcd`），永远不会下发到浏览器。

---

## AI 模型 API 配置

路径：**管理后台 → API 与模型**

### 1. 添加服务商

| 服务商 | 类型 | Base URL | 对话地址（系统自动拼） | 能力 |
| --- | --- | --- | --- | --- |
| DeepSeek 官方 | `deepseek` | `https://api.deepseek.com` | `${base}/chat/completions` | 仅对话 |
| GRSAI | `grsai` | `https://grsaiapi.com`（国内节点 `https://grsaia.dakka.com.cn`） | `${base}/v1/chat/completions` | 对话 + 绘画 |

填写 API Key → 「测试连接」确认可用 → 保存。

### 2. 添加模型

- `kind = chat`：模型 ID 例如 `deepseek-chat`、`deepseek-reasoner`、`gpt-6.2-sol`、`gemini-3.1-pro`
- 勾选「启用」后前台选择器才可见；勾选「默认」作为新会话首选项
- 排序值决定下拉顺序

**默认模型的两个联动规则**（已实现，避免出现「默认但未启用」的矛盾状态）：

- 设为默认 → 自动置为启用
- 停用当前默认 → 自动取消默认并切换到排序最前的已启用同类型模型，界面提示新默认

> 改完配置前台不生效？先确认已**重新构建并发布**、且浏览器不是旧缓存 —— `/api/models` 已带 `Cache-Control: no-store`，前台每次进页面都会重拉，但代码没发布的话线上仍是旧版本。

### 3. 计费与额度

按实际返回的 `usage`（prompt / completion / total tokens）记录调用，成本单价在服务商配置里维护，用于「每日成本上限」和概览页估算。

---

## AI 绘画接口配置

绘画模型挂在 **GRSAI** 服务商下（`deepseek` 不支持图片生成，保存时会被拦截并给出中文提示）。

模型配置里需要两个关键字段：

### `apiStyle`（接口风格）

| apiStyle | 生成接口 | 轮询接口 | 适用 |
| --- | --- | --- | --- |
| `unified` | `POST /v1/api/generate` | `GET /v1/api/result` | GRSAI 新版统一接口 |
| `nano-banana` | `POST /v1/draw/nano-banana` | `/v1/draw/result` | 香蕉系列 |
| `gpt-image` | `POST /v1/draw/completions` | `/v1/draw/result` | GPT Image 系列 |

轮询返回体形如 `{ id, results: [{ url }], progress, status: running|succeeded|failed, failure_reason }`；异步提交时 `webHook` 传 `"-1"` 表示立即返回 id 走轮询。

### `aspectRatio` 的参数格式（最容易踩的坑）

- **`gpt-image` 系列**：`aspectRatio` 必须传**精确像素**如 `1536x2048`，传 `"3:4"` 会直接失败
- **`nano-banana` / `unified`**：传比例字符串如 `"3:4"`，配合 `imageSize` 档位

像素换算表在 [`shared/image-dimensions.ts`](shared/image-dimensions.ts)，例如 2K 3:4 = `1536x2048`。

> 已实测：部分模型自身上限低于标称档位（如 `gpt-image-2.6` 在 2K 3:4 只返回 1086×1448）。所以作品信息里显示的是**实际生成尺寸**，与所选档位不符时会明确提示，不会假装达标。4K 档同理（实测 2448×3264，期望 2160×2880）。

### 图片持久化

GRSAI 返回的图片链接**约 2 小时失效**。系统在后台任务中捕获请求上下文，把图下载后经 `FileService` 转存，再把稳定地址写入 `artwork`；转存失败时退回临时地址并写错误日志（管理后台可见）。

绘画失败时用户只看到归类后的中文提示（未配置 Key / 服务商不支持绘画 / 模型 ID 不存在 / 上游报错），GRSAI 原始错误体（最多 8000 字符）写入 `api_call_log.error_message`，仅管理后台可见。

---

## 启动项目

```bash
# 开发
npm run dev

# 生产构建 + 启动
npm run build
npm run start
```

访问：

| 地址 | 说明 |
| --- | --- |
| `/` | AI 问答（首页） |
| `/draw` | AI 绘画 |
| `/login` `/register` `/forgot-password` | 账号相关 |
| `/settings` | 个人中心 |
| `/admin` | 管理后台（需管理员角色） |

---

## 首次使用与管理员初始化

1. 部署完成后打开 `/register`，**注册的第一个账号自动成为管理员**（此时无需邮箱验证码）
2. 该账号登录后进入 `/admin`
3. 按顺序配置：
   1. 「API 与模型」→ 填 DeepSeek / GRSAI 的 API Key，启用需要的模型
   2. 「使用额度」→ 按需调整每日次数与全站上限
   3. 「系统设置 → 邮件服务」→ 填 SMTP，先保存再发测试邮件；确认可用后再开启「要求邮箱验证」
   4. 「网站设置」「SEO 设置」→ 保存后前台立即生效
4. 其余用户从 `/register` 正常注册

> ⚠️ 第一个管理员请立刻修改初始密码，不要在公开环境沿用默认密码。

---

## 常见问题

**Q1：`npm install` 报 `@lark-apaas/*` 找不到？**
换镜像：`npm config set registry https://registry.npmmirror.com`。这些包在公共 npm 上有发布，不需要私有 token。

**Q2：`npm run dev` 起来了但登录 / 对话报数据库错误？**
`PG_DATABASE` 没注入。平台路线请确认 `lark-cli apps +env-pull` 成功（会写入 `.env.local`），且 `.spark/meta.json` 里有正确的 `app_id`；自建路线需要自己替换数据库注入。

**Q3：后台加了模型，前台下拉里看不到？**
依次检查：① 模型是否「启用」；② 是否已重新构建发布（改了代码没发布，线上还是旧版）；③ 浏览器强刷一次（`Ctrl+F5`）。

**Q4：前台模型下拉只有第一个模型可选？**
历史 bug，已修复：Select 下拉视口高度曾被固定成单行，其余选项被藏在可视区外。若仍复现，确认用的是最新代码。

**Q5：选了 2K 出来的不是 2K？**
两层原因：① `gpt-image` 系列必须传精确像素而不是 `"3:4"`；② 模型自身上限低于标称值。作品信息里显示的是实际像素，与档位不符会有提示。

**Q6：`generate failed` 怎么排查？**
去「管理后台 → 系统设置 → 调用日志」看 `error_message`，里面是上游原始错误体。最常见是比例传了字符串、模型 ID 不存在、Key 无效或余额不足。

**Q7：点开历史图片黑屏一下？**
原图可能十几 MB，直接加载会等好几秒。当前实现是先用 `w_640` 缩略图瞬间铺满，再后台换 `w_1920` WebP，通常 0.6 秒内全清晰。若仍长时间黑屏，检查 `FileService` 存储域名是否可达、CDN 缓存是否正常。

**Q8：图片链接过一段时间失效了？**
说明服务端转存失败（走了「回退保留临时地址」分支）。查调用日志中的转存错误，确认 `FileService` 可用。

**Q9：注册提示「邮箱验证服务尚未配置」？**
正常行为。已有管理员且未配置 SMTP 时，系统会明确阻止注册而不是伪造验证码。先去后台配 SMTP。

**Q10：管理员会被次数限制吗？**
不会。管理员跳过每日问答 / 绘画上限、单用户额度、单模型限额、全站调用与成本上限、并发限制，直接用 token；但用量与调用日志照常记录。

**Q11：Windows 下 `npm run build` 报 `'NODE_ENV' 不是内部或外部命令`？**
脚本里用了 Unix 的行内变量写法，cmd / PowerShell 不支持。用 Git Bash 执行即可，或手动设变量后直接调用：

```powershell
$env:NODE_ENV='production'; npx vite build --config vite.config.ts
```

详见 [`docs/installation.md`](docs/installation.md#windows-用户的两种解法)。

---

## 安全说明

- API Key、SMTP 授权码：AES-256-GCM 加密入库，接口只返回脱敏值，**绝不下发前端**
- 密码：`crypto.scrypt` 加盐哈希，不存明文
- 业务鉴权走 `X-App-Auth-Token`（平台代理会覆盖 `Authorization`，所以不能直接用标准头）
- 所有上游 AI 请求都在服务端发起，前端只与本域 `/api/*` 通信，浏览器里抓不到任何第三方密钥
- 数据库全表启用 RLS，业务权限由服务端 `req.appUser` 校验
- 提交前请确认 `.env` / `.env.local` 未入库（`.gitignore` 已包含）
- 生产环境建议关闭 `LOG_REQUEST_BODY` / `LOG_RESPONSE_BODY`，避免日志里出现用户对话内容

发现安全问题请通过 Issue 私下沟通，不要在公开 Issue 里贴密钥。

---

## 更新与维护

```bash
git pull
npm install          # 依赖有变更时才需要
npm run build        # 平台部署会自动执行
```

改动建议遵守 [`AGENTS.md`](AGENTS.md) 里的约定：

- `server/database/schema.ts` 由平台自动生成，**不要手改**，改表请走平台 schema 同步
- 新增后端模块在 `server/modules/<name>/`，并在 `app.module.ts` 的 `business-modules` 区段注册（`ViewModule` 必须留在最后）
- 新增页面放 `client/src/pages/`，非首页走懒加载
- 提交前跑 `npm run type:check && npm run lint`

后续可扩展方向（当前刻意未做）：充值 / 积分 / 会员、多轮图片编辑、团队空间、调用量看板图表化。

---

## 相关文档

- [`docs/installation.md`](docs/installation.md) —— 安装、启动、排错全流程
- [`docs/configuration.md`](docs/configuration.md) —— 环境变量、服务商、模型、绘画参数详解
- [`AGENTS.md`](AGENTS.md) —— 实现细节与踩坑记录（很多「为什么这么写」都在里面）

---

## License

未指定开源许可证。如需公开分发，请自行补充 LICENSE 文件（如 MIT / Apache-2.0）。
