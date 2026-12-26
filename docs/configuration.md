# 配置详解

本文覆盖三类配置：

1. **环境变量**（`.env`，服务启动前生效）
2. **系统设置**（管理后台填写，存数据库，保存即生效）
3. **服务商与模型**（管理后台填写，API Key 加密入库）

---

## 一、环境变量

文件：项目根目录 `.env`（从 `.env.example` 复制）。`.env` 与 `.env.local` 均被 `.gitignore` 忽略。

### 服务端

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `NODE_ENV` | `development` | `production` 时启用生产行为（错误细节不外泄等） |
| `SERVER_HOST` | `localhost` | 后端监听地址，容器内部署可设 `0.0.0.0` |
| `SERVER_PORT` | `3000` | 后端端口 |
| `CLIENT_DEV_PORT` | `8080` | 仅开发期前端端口 |
| `CLIENT_BASE_PATH` | `/` | 部署在子路径时填写，如 `/app/app_xxx` |

### 日志

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `LOG_DIR` | `./logs` | 日志输出目录 |
| `LOG_REQUEST_BODY` | `true` | 记录请求体。**生产建议 `false`**，否则用户对话内容会落盘 |
| `LOG_RESPONSE_BODY` | `true` | 记录响应体，同上 |
| `MAX_RESTART_COUNT` / `RESTART_DELAY` | 由脚本兜底 | dev 脚本崩溃重启策略 |

### 平台注入（不要手填）

| 变量 | 来源 | 用途 |
| --- | --- | --- |
| `PG_DATABASE` | 妙搭运行时 | PostgreSQL 连接，Drizzle ORM 使用 |
| `LARK_APP_ID` / `LARK_APP_SECRET` | 妙搭运行时 | 平台应用身份 |
| `SUDA_WEBUSER` | `env-pull` 下发 | 沙箱内当前用户身份（JSON 字符串） |
| `MIAODA_APP_TYPE` / `MIAODA_LOCAL_DEV` | `scripts/dev-local.js` 自动设置 | 本地开发标记 |
| `MIAODA_RUNTIME_ENTRIES` | 可选 | 声明需要保留的运行时入口文件（构建裁剪用） |
| `MIAODA_GIT_MAX_FILE_MIB` | 可选 | 提交钩子限制单文件大小 |

> ⚠️ 手工把这些值写进 `.env` 通常无效——它们在平台启动阶段由运行时注入，优先级更高。

---

## 二、系统设置（后台 → 各页面）

全部存于 `system_setting` 表，读写由 `SettingsService` 统一处理，缺字段自动合并默认值。

### 网站设置（`site`）

| 字段 | 默认 | 说明 |
| --- | --- | --- |
| `siteName` | `AI问答` | 站点名称 |
| `siteLogo` / `favicon` | 空 | 图片地址 |
| `welcomeText` | `今天想聊些什么？` | 首页欢迎语 |
| `siteDescription` | 一句话介绍 | 首页副标题 |
| `quickPrompts` | 4 条（AI写作 / 学习答疑 / 代码编程 / 办公助手） | 首页快捷提示词卡片 |
| `announcement` | 空 | 全站公告条 |
| `defaultTheme` | `system` | `light` / `dark` / `system` |
| `registrationOpen` | `true` | 是否开放注册 |
| `requireEmailVerification` | `true` | 注册是否要邮箱验证码（需先配 SMTP） |
| `chatEnabled` / `imageEnabled` | `true` | 功能总开关 |
| `maintenanceMode` | `false` | 维护模式 |
| `contact` | 空 | 联系方式（页脚展示） |

### 额度设置（`quota`）

| 字段 | 默认 | 说明 |
| --- | --- | --- |
| `allowGuest` | `false` | 是否允许未登录使用 |
| `dailyChatLimit` | `20` | 每用户每日问答次数 |
| `dailyImageLimit` | `2` | 每用户每日绘画张数 |
| `globalDailyApiLimit` | `2000` | 全站每日上游调用上限 |
| `globalDailyCostLimit` | `50` | 全站每日预计成本上限（元） |
| `maxConcurrentRequests` | `3` | 全站并发上限 |
| `modelDailyLimits` | `{}` | 单模型用户级限额，如 `{ "deepseek-chat": 10 }` |

**管理员豁免**：`role === 'admin'` 的账号跳过以上全部限制，直接消耗 token；用量与调用日志照常写入，便于统计成本。

**统计口径**：按北京时间自然日，落在 `usage_daily`；扣减为原子操作（`INSERT ... ON CONFLICT DO UPDATE ... WHERE`），并发下不会超卖；调用失败且无任何内容产出时自动退款。

### SEO 设置（`seo`）

标题 / 描述 / 关键词 / 分享标题 / 分享描述 / 分享封面 / 站点 URL。

保存后由 `SeoController` 动态输出 `/robots.txt` 与 `/sitemap.xml`，无需手写静态文件。

### 邮件设置（`smtp`）

| 字段 | 默认 | 说明 |
| --- | --- | --- |
| `host` | 空 | 如 `smtp.qq.com`、`smtp.exmail.qq.com` |
| `port` | `465` | 465 配 `secure=true`；587 配 `false` |
| `secure` | `true` | 是否 SSL |
| `user` | 空 | 发件邮箱账号 |
| `pass` | 空 | 邮箱**授权码**（不是登录密码），AES-256-GCM 加密入库 |
| `fromEmail` / `fromName` | 空 / `AI问答` | 发件人 |
| `enabled` | `false` | 总开关 |

配置顺序：**先保存 → 再点「发送测试邮件」→ 收到后再开启「要求邮箱验证」**。

验证码规则：6 位、10 分钟有效、60 秒发送间隔、每邮箱每小时最多 5 次、最多试 5 次。

### 安全设置（`security`）

| 字段 | 默认 | 说明 |
| --- | --- | --- |
| `maxLoginAttempts` | `10` | 连续失败次数上限 |
| `loginLockMinutes` | `15` | 锁定时长 |
| `maxUploadSizeMb` | `10` | 上传大小上限 |

---

## 三、服务商配置（后台 → API 与模型 → 服务商）

| 字段 | 说明 |
| --- | --- |
| 名称 | 仅用于识别，如 `DeepSeek 官方`、`GRSAI` |
| 类型 | `deepseek`（仅对话）/ `grsai`（对话 + 绘画） |
| Base URL | DeepSeek：`https://api.deepseek.com`；GRSAI：`https://grsaiapi.com` |
| API Key | 加密入库，列表只显示 `sk-****abcd` |
| 超时 | 单次上游请求超时（秒） |
| 最大输出 | 默认 `max_tokens` |
| 成本单价 | 用于成本估算与每日成本上限 |

**能力约束**：绘画模型不允许挂到不支持图片生成的服务商（`deepseek`）。保存时前后端双重校验，直接给出中文错误并阻止保存。

**连接测试**：保存前点「测试连接」，会发一次最小请求验证 Key 与地址。

---

## 四、模型配置（后台 → API 与模型 → 模型）

| 字段 | 说明 |
| --- | --- |
| 名称 | 前台显示名，如 `DeepSeek Chat` |
| 模型 ID | 上游真实 ID，如 `deepseek-chat`、`gpt-6.2-sol`、`gpt-image-2.6` |
| 类型 | `chat` / `image` |
| 所属服务商 | **必须显式选择**（新增时不预选，避免误挂） |
| 启用 | 未启用则前台不可见 |
| 默认 | 作为新会话默认模型 |
| 排序 | 数值越小越靠前 |
| `config` | 类型相关参数，见下 |

### 对话模型 `config`

| 字段 | 说明 |
| --- | --- |
| `maxTokens` | 单次回复上限 |
| `temperature` | 采样温度 |
| 其他 | 透传给上游的额外参数 |

### 绘画模型 `config`

| 字段 | 说明 |
| --- | --- |
| `apiStyle` | `unified` / `nano-banana` / `gpt-image`，**必须与上游文档一致** |
| `aspectRatios` | 可选比例列表，如 `["1:1","3:4","16:9"]` |
| `imageSizes` | 可选尺寸档位，如 `["1K","2K"]` |
| `maxReferences` | 参考图数量上限 |
| `maxCount` | 单次最多生成张数 |

### 默认模型的联动规则

- 设为默认 → 自动置为启用（避免「默认但未启用」）
- 停用当前默认 → 自动取消默认并切换到排序最前的已启用同类型模型；没有可用模型时清空默认标记
- 保存接口返回 `AdminModelSaveResult`（`autoEnabled` / `defaultChanged` / `newDefaultName`），前端据此提示

### 缓存行为

`/api/models` 返回 `Cache-Control: no-store`；前台查询 `staleTime/gcTime = 0` 且 `refetchOnMount: 'always'`。所以后台改完、刷新前台页面就生效——**前提是代码已经重新构建发布**。

---

## 五、绘画参数换算

`shared/image-dimensions.ts` 定义「比例 × 档位 → 精确像素」：

| 比例 | 1K | 2K | 4K |
| --- | --- | --- | --- |
| 1:1 | 1024×1024 | 2048×2048 | 2880×2880 |
| 3:4 | 768×1024 | 1536×2048 | 2160×2880 |
| 4:3 | 1024×768 | 2048×1536 | 2880×2160 |
| 9:16 | 576×1024 | 1152×2048 | 1620×2880 |
| 16:9 | 1024×576 | 2048×1152 | 2880×1620 |

传参规则：

- `apiStyle = gpt-image`（或模型 ID 以 `gpt-image` 开头）→ `aspectRatio` 传 `"1536x2048"` 这种精确像素
- `nano-banana` / `unified` → `aspectRatio` 传 `"3:4"`，另配 `imageSize = "2K"`

### 实测上限（重要，别照标称值承诺）

| 模型 | 档位 | 期望 | 实测 |
| --- | --- | --- | --- |
| `gpt-image-2.6` | 2K 3:4 | 1536×2048 | 1086×1448 |
| `gpt-image-2.6` | 1K 1:1 | 1024×1024 | 1254×1254（约 1.57MP 上限） |
| `gpt-image-2.6-sunburst` | 2K 3:4 | 1536×2048 | 1536×2048 ✅ |
| 通用 4K 3:4 | 4K | 2160×2880 | 2448×3264 |

系统行为：下载后解析**真实宽高**写入 `artwork.image_width/image_height`，前台展示实际尺寸；与所选档位不一致时给出明确提示，不会假装达标。

---

## 六、上游接口速查

### 对话（OpenAI 兼容）

| 服务商 | 地址 |
| --- | --- |
| DeepSeek | `POST {base}/chat/completions` |
| GRSAI | `POST {base}/v1/chat/completions` |

流式返回 SSE，`usage` 含 `prompt_tokens` / `completion_tokens` / `total_tokens`。服务端再包装成 `application/x-ndjson` 给前端（`meta` → `delta`×N → `done`/`error`）。

### 绘画

| apiStyle | 生成 | 轮询 |
| --- | --- | --- |
| `unified` | `POST {base}/v1/api/generate` | `{base}/v1/api/result` |
| `nano-banana` | `POST {base}/v1/draw/nano-banana` | `{base}/v1/draw/result` |
| `gpt-image` | `POST {base}/v1/draw/completions` | `{base}/v1/draw/result` |

轮询返回：`{ id, results: [{ url }], progress, status: running|succeeded|failed, failure_reason, error }`。

提交时 `webHook: "-1"` 表示立即返回 id 走轮询；`replyType` 可选 `json` / `stream` / `async`。

> 🔴 **图片 URL 约 2 小时失效**。必须服务端下载转存后再对外提供，否则用户过一会儿再打开就是裂图。

---

## 七、错误码与提示对照

| 场景 | 用户看到的 | 后台看什么 |
| --- | --- | --- |
| 未配置 API Key | 服务商未配置 API Key | 调用日志无记录（在入参校验阶段就拦了） |
| 绘画模型挂错服务商 | 该服务商不支持图片生成 | 保存阶段即被拦截 |
| 模型 ID 不存在 | 模型不存在或不可用 | `api_call_log.error_message` 上游原文 |
| 比例传错格式 | 生成失败，请稍后重试 | `generate failed` + 上游错误体 |
| 上游超时 | 请求超时，请重试 | 超时时间与耗时 |
| 额度用尽 | 今日次数已用完 | `usage_daily` 当日记录 |

原始错误体最多截取 8000 字符入 `api_call_log.error_message`，**仅管理后台可见**，前台只展示归类后的中文提示。
