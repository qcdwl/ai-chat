# AI问答 · 项目研发规范

## 应用概览

集 AI 智能问答与 AI 绘画于一体的轻量级 AI 工作台，支持多用户邮箱注册登录、个人中心、历史记录与管理后台。第一版不含充值、积分、会员、支付等商业化功能，但用户 / 模型 / 额度 / API 调用日志分表独立，便于后续扩展。

## 技术栈

- 前端：React 19 + TypeScript + Tailwind CSS 4 + shadcn/ui + lucide-react + react-query + react-router-dom v7
- 后端：NestJS 10 + Drizzle ORM + 应用 PostgreSQL（`PG_DATABASE` 注入）
- 渲染：react-markdown + remark-gfm + remark-math + rehype-katex + rehype-highlight
- 邮件：nodemailer（SMTP 配置存数据库，密码 AES-256-GCM 加密）
- 文件：前端 `dataloom` 上传参考图 / 头像；服务端 `FileService` 持久化 AI 生成图片

## 后端结构（server/）

- `modules/settings`：`SettingsService`（全局）读写 `system_setting`（site / seo / quota / smtp / security / `_secret`），自动合并默认值；`SeoController` 提供 `/robots.txt`、`/sitemap.xml`；`SiteController` 提供公开配置 `GET /api/site/config`
- `modules/mail`：`MailService` 发送验证码 / 测试邮件，未配置 SMTP 时抛出明确中文错误
- `modules/auth`：自建业务账号体系（邮箱 + 密码 + 邮箱验证码），`AppAuthGuard` / `AdminGuard` 读取 `X-App-Auth-Token` 验签并加载 `req.appUser`；`AuthController`、`AccountController`、`AdminUsersController`
- `modules/ai`：`ModelsService`（公开模型 / 管理员服务商与模型 CRUD / 连接测试）、`UpstreamService`（OpenAI 兼容 SSE 流式对话、GRSAI 图片生成与轮询）、`ChatService`（流式 NDJSON 输出、对话持久化、重新生成、编辑重问）、`ImageService`（后台任务、进度、图片持久化、作品管理）、`UsageService`（服务端额度与并发控制）、`LogsService`（API 调用日志、系统错误日志、管理统计）
- `modules/admin`：`AdminController` 聚合统计、服务商/模型管理、设置、SMTP 测试、日志查询
- `common/interceptors/error-log.interceptor.ts`：5xx 错误写入 `system_error_log`

## 数据表（server/database/schema.ts 自动生成，禁止手改）

`app_user`、`email_code`、`api_provider`、`ai_model`、`conversation`、`message`、`image_task`、`artwork`、`usage_daily`、`api_call_log`、`system_error_log`、`system_setting`。全部启用 RLS，业务权限由服务端 `req.appUser` 校验（数据库策略允许 anon/authenticated 读写，供自建账号体系在公开访问下工作）。

## 认证与安全约定

- 业务 JWT 通过 `X-App-Auth-Token: Bearer <token>` 传输（平台代理会覆盖 `Authorization`）；前端统一在 `client/src/lib/api-client.ts` 注入，并设置 `meta.autoJumpToLogin: false`
- JWT 使用 `system_setting._secret.jwt` 做 HS256 签名；payload 含 `pv`（密码哈希摘要），修改密码后旧 token 自动失效；有效期 30 天
- 密码使用 Node `crypto.scrypt` 加盐哈希，禁止明文存储
- API Key / SMTP 授权码使用 `_secret.enc` 做 AES-256-GCM 加密后入库，接口只返回脱敏值，禁止下发前端
- 首个注册账号自动成为管理员；之后注册受「开放注册」「要求邮箱验证」开关约束。未配置 SMTP 且已有管理员时阻止注册并提示，不伪造验证码
- 验证码：6 位、10 分钟有效、60 秒发送间隔、每邮箱每小时最多 5 次、最多尝试 5 次
- 登录失败按邮箱计数，达到 `security.maxLoginAttempts` 后锁定 `loginLockMinutes`

## AI 与额度

- 模型配置：`api_provider`（类型 deepseek / grsai、Base URL、超时、最大输出、加密 Key）+ `ai_model`（kind chat/image、启用、默认、排序、`config`）
- 服务商能力：`deepseek` 仅支持对话；`grsai` 支持对话与绘画。绘画模型保存时校验所属服务商，挂到不支持图片生成的服务商直接返回中文错误并阻止保存；前端模型表单必须显式选择服务商（新增不预选），绘画类型只允许选择支持图片生成的服务商
- 对话地址：deepseek `${base}/chat/completions`；grsai `${base}/v1/chat/completions`
- 绘画接口风格 `config.apiStyle`：`unified`（`/v1/api/generate` + `/v1/api/result` 轮询）、`nano-banana`（`/v1/draw/nano-banana` + `/v1/draw/result`）、`gpt-image`（`/v1/draw/completions` + `/v1/draw/result`）
- GRSAI gpt-image 系列（模型 ID 以 `gpt-image` 开头或 `apiStyle=gpt-image`）的 `aspectRatio` 传精确像素 `宽x高`，由 `shared/image-dimensions.ts` 按比例/尺寸换算（2K 3:4 = 1536x2048）；nano-banana 等才传比例字符串 + `imageSize`
- 生成图片下载后解析真实宽高写入 `artwork.image_width/image_height` 与任务结果，前台展示实际尺寸；与所选尺寸不一致时提示实际尺寸与期望值
- 绘画页图片预览统一使用 `components/ImageLightbox.tsx`：全屏黑底纯图片查看器，不展示标题/工具条/信息/按钮；当前任务结果、历史作品、参考图缩略图均可点击放大。列表缩略图 (w_640) 先立即占位，后台加载展示图（原图宽 ≤1920 直接展示，>1920 用 w_1920 webp；原图仅用于下载）后无缝替换，加载中仅显示极简转圈，当前图加载完成后预加载相邻图。普通滚轮/键盘 ←→ 切换上一张/下一张（首尾循环、淡入淡出位移过渡，放大状态也切换并复位），Ctrl+滚轮以鼠标位置为中心缩放（100%-800%），未按 Ctrl 绝不缩放；保留放大后左键拖拽平移（grab/grabbing）、双击复位/适应屏幕双击关闭、Esc/点击黑色空白关闭；下载、复制提示词、再次生成、删除保留在历史作品卡片悬停操作中
- 绘画失败时用户只看到归类后的中文提示；GRSAI 原始错误体（最多 8000 字符）写入 `api_call_log.error_message`，仅管理后台调用日志可见
- 聊天响应为 `application/x-ndjson`：`meta` → `delta`* → `done` / `error`；客户端断开时服务端中止上游并保存已生成内容为 `stopped`
- 默认模型约束：设默认时自动将模型置为启用；停用当前默认模型时自动取消默认并切换到排序最前的已启用同类型模型（无可用模型则清空默认标记），保存接口返回 `AdminModelSaveResult`（`autoEnabled` / `defaultChanged` / `newDefaultName`），前端据此提示
- 公开模型列表 `/api/models` 返回 `Cache-Control: no-store`，前台对话与绘画页模型查询 `staleTime/gcTime=0` 且 `refetchOnMount: always`，保证后台变更后每次进入页面都能刷新
- 首页输入框内的模型标签为可点击的 `ModelSelector`，展示全部已启用对话模型，选择写 `localStorage`（`aiqa_chat_model`）记住
- 管理员（`role === 'admin'`）跳过每日问答/绘画上限、单用户额度、单模型用户级限额、全站调用/成本上限与并发限制，但用量与调用日志照常写入；普通用户限制不变
- 上游错误按 `chat` / `image` 区分提示：图片错误需区分服务商未配置 API Key、服务商不支持图片生成、模型实际 ID 不存在、接口地址/上游具体错误，不统一显示「模型不可用」
- 额度：`usage_daily` 按北京时间自然日统计，`consumeChat/consumeImages` 用 `INSERT ... ON CONFLICT DO UPDATE ... WHERE` 原子扣减；失败且无内容时退款；全站每日调用/成本上限、单模型上限、并发上限在服务端校验
- 生成图片链接约 2 小时有效：服务端下载后通过 `FileService.upload` 持久化（后台任务捕获请求上下文），失败时回退保留临时地址并写入错误日志

## 前端结构（client/src/）

- `app.tsx`：Provider（Theme → SiteConfig → Auth）与路由；首页 `/` 为 AI 问答（静态 import），其余页面懒加载 + Skeleton fallback
- 布局：`components/layout/AppLayout.tsx`（可折叠侧边栏 + 移动端 Sheet 抽屉）、`SidebarContent`、`ConversationList`、`ModelSelector`、`UserMenu`
- 页面：`pages/chat`（欢迎态 / 对话态、流式、停止、重新生成、编辑）、`pages/draw`（创作设置、参考图上传、任务进度、历史作品网格）、`pages/auth`、`pages/settings`、`pages/admin/*`
- 管理后台表格统一使用 `@lark-apaas/client-toolkit/antd-table`，后端分页、固定列、`scroll.y`
- 状态：react-query（queryKey：`conversations`、`conversation`、`models`、`artworks`、`usage-today`、`admin/*`），写操作 `retry: false`，成功后 invalidate 对应作用域

## 设计规范（ChatGPT 风格，简洁克制）

- 背景：浅色 `--background` 纯白、侧边栏 `--sidebar` 浅灰；深色由 `.dark` 类切换（`ThemeProvider` 写入 `documentElement`）
- 文字：主文字 `--foreground` 深灰，次要 `--muted-foreground`；标题 `text-xl/2xl font-semibold tracking-tight`，正文 `text-sm` / 对话 `text-[15px] leading-relaxed`
- 圆角：卡片 `rounded-xl`，输入框 `rounded-2xl`，按钮 `rounded-md`，胶囊标签 `rounded-full`
- 间距：页面内容 `max-w-3xl`（对话）/ `max-w-7xl`（绘画与管理后台），卡片内边距 `p-4`，区块间距 `space-y-4/5`，并排元素用 `gap-2/3/4`
- 边框与阴影：`border` 细边框 + 轻阴影；避免大面积高饱和色块，Alert 使用浅色底 + 语义色文字
- 图标：仅 lucide-react 线性图标；不使用 Emoji
- 响应式：`md` 断点切换侧边栏与抽屉；移动端输入区适配 `env(safe-area-inset-bottom)`；避免横向溢出
- 主题色：主色 `--primary` 蓝色，用于主按钮、链接、选中态；错误用 `--destructive`，成功/警告用浅底语义色

## 管理员初始化与配置

1. 首次部署后访问 `/register`，第一个注册账号自动成为管理员（无需验证码），随后进入 `/admin`
2. 管理后台「API 与模型」：填写 DeepSeek / GRSAI 的 API Key，启用需要的模型；绘画模型按 GRSAI 文档填写模型 ID、接口风格、比例、尺寸、参考图上限
3. 「系统设置 → 邮件服务」：填写 SMTP 后先保存，再发送测试邮件；配置完成后可开启「要求邮箱验证」
4. 「使用额度」「网站设置」「SEO 设置」保存后前台立即生效

## 已知未联调项

- 真实 DeepSeek / GRSAI 调用依赖管理员配置 API Key，当前环境无真实密钥，未做真实调用验证；已用本地模拟上游验证流式、重试、额度、持久化链路
- SMTP 真实发信依赖邮箱授权码，未做真实发信验证
- 服务端 `FileService` 图片持久化与前端 dataloom 上传在沙箱本地入口不可达（平台 runtime 路由），需在预览 / 发布态验证
