# 安装与启动

本文把「从零到能打开页面」拆成可照抄的步骤，面向没有开发经验的读者。

---

## 一、先确认你要走哪条路线

| 路线 | 适合谁 | 需要什么 |
| --- | --- | --- |
| **A. 平台路线（推荐）** | 想直接拥有一个能对话的站点 | 妙搭应用开发权限 + `lark-cli` |
| **B. 自建路线** | 有自己的服务器和 DevOps | 自备 PostgreSQL、对象存储，并改少量代码 |

判断方式很简单：如果你拿到的是**妙搭里的一个应用**，走 A；如果你只是 clone 了这份代码想要自己跑起来，走 B。

**不要期待 clone 完就能直接用** —— 本项目依赖平台注入的数据库连接与文件存储服务，见 [README 的「运行环境说明」](../README.md#运行环境说明务必先读)。

---

## 二、环境准备（两条路线都要）

### 1. 安装 Node.js

要求 **Node ≥ 22.18**、npm ≥ 10。检查：

```bash
node -v
npm -v
```

版本偏低请到 <https://nodejs.org> 下载 LTS 安装包。

### 2. 换 npm 镜像（国内建议）

```bash
npm config set registry https://registry.npmmirror.com
```

项目内已有 `.npmrc` 指向该镜像，一般无需手动设置。

### 3. 获取代码

```bash
git clone https://github.com/qcdwl/ai-chat.git
cd ai-chat
```

### 4. 安装依赖

```bash
npm install
```

安装过程会执行 `postinstall`（`fullstack-cli action-plugin init`）。若这一步报错但依赖已经装完，可以先继续，功能不受影响。

> 卡住不动是网络问题，先确认镜像生效：`npm config get registry`。

### 5. 配置环境变量

```bash
# Windows（cmd / PowerShell）
copy .env.example .env

# macOS / Linux
cp .env.example .env
```

默认值就能跑，先不用改。

---

## 三、路线 A：在妙搭平台运行

1. 确认 `lark-cli` 已安装并登录：

   ```bash
   lark-cli --version
   ```

2. 确认项目根目录 `.spark/meta.json` 里有你的 `app_id`（形如 `app_xxxxxxxx`）。没有的话先在平台侧初始化应用。

3. 拉取平台凭证（会写入 `.env.local`，该文件不进 git）：

   ```bash
   lark-cli apps +env-pull --app-id <你的 app_id> --as user
   ```

4. 启动：

   ```bash
   npm run dev
   ```

   `npm run dev` 实际会依次执行：`env pull` → 同步 skills → 并发启动后端 `3000` 与前端 `8080`。

5. 打开 <http://localhost:8080>。

**成功标志**：首页能正常渲染、没有数据库报错弹窗；访问 `/register` 可以注册（第一个账号即管理员）。

---

## 四、路线 B：自建服务器运行

这条路线需要写代码，不是改配置。共三处：

### 1. 数据库

`server/modules/ai/*.service.ts` 通过 `@lark-apaas/fullstack-nestjs-core` 注入的 `PG_DATABASE` 拿 Drizzle 实例。自建时改为：

```ts
// 示例：替换为自建 postgres-js 连接
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';

const client = postgres(process.env.DATABASE_URL!);
const db = drizzle(client);
```

并把 `server/database/schema.ts` 里的表结构在数据库中创建出来（该文件是 Drizzle 表定义，可直接用于 `drizzle-kit push`）。

### 2. 文件存储

`server/modules/ai/image.service.ts` 依赖平台的 `FileService` 上传文件。自建时把它替换成你的对象存储（S3 / OSS / COS / MinIO）或本地磁盘 + 静态服务，保持「上传后返回可访问 URL」的语义即可。

### 3. 平台身份

`server/common/lark-openapi.ts` 在平台内会使用 `LARK_APP_ID` / `LARK_APP_SECRET`。纯自建场景下这部分能力（如平台侧用户信息）不需要，可保留但不配置。

改完后：

```bash
npm run build
npm run start
```

---

## 五、验证清单

按顺序过一遍，全部通过说明部署成功：

| # | 检查项 | 期望 |
| --- | --- | --- |
| 1 | `npm run type:check` | 无类型错误 |
| 2 | 打开首页 | 正常渲染，无白屏 |
| 3 | `/register` 注册 | 首个账号成为管理员 |
| 4 | `/admin` 打开 | 后台各页面可进入 |
| 5 | 后台加一个对话模型并启用 | 前台选择器出现该模型 |
| 6 | 发一条消息 | 流式逐字输出，结束后自动落库 |
| 7 | `/draw` 生成一张图 | 有进度、出图、作品入库 |
| 8 | 刷新页面 | 历史对话 / 历史作品仍在 |
| 9 | 后台调用日志 | 能看到刚才两条调用记录 |

---

## 六、排错速查

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| 启动直接抛 `平台模式需要基础域名，请设置环境变量 FORCE_AUTHN_INNERAPI_DOMAIN` | 平台运行时环境未就绪，`PlatformModule` 拿不到平台域名 | 这是**只有平台内才能跑**的典型报错。走路线 A（`env-pull` 后启动），或按路线 B 替换平台能力 |
| `npm install` 报 404 / 找不到包 | 镜像不对 | `npm config set registry https://registry.npmmirror.com` |
| 启动即报 `PG_DATABASE` 相关错误 | 数据库连接未注入 | 路线 A 重跑 `env-pull`；路线 B 完成上面第 1 步 |
| 端口占用 `EADDRINUSE` | 3000 / 8080 被占 | 改 `.env` 里 `SERVER_PORT` / `CLIENT_DEV_PORT` |
| 登录后立刻被登出 | JWT 密钥未初始化 | 平台路线检查 `system_setting._secret` 是否写入成功 |
| 前台模型列表为空 | 没有已启用的模型 | 后台「API 与模型」启用至少一个 |
| 绘画一直 running | 上游慢或轮询失败 | 看后台调用日志；确认 `apiStyle` 与模型匹配 |
| 图片打不开 | `FileService` 不可达 | 检查存储域名 / 权限；看转存错误日志 |
| Windows 上 `npm run dev` / `npm run build` 报 `'NODE_ENV' 不是内部或外部命令` | 脚本里用了 Unix 的行内变量写法 `NODE_ENV=production vite build`，cmd / PowerShell 不认 | 见下面「Windows 用户的两种解法」 |

### Windows 用户的两种解法

**解法一：用 Git Bash（推荐）**

装了 Git for Windows 就有 Git Bash，在其中执行 `npm run dev` / `npm run build`，与 macOS / Linux 完全一致。

**解法二：在 PowerShell 里手动设置环境变量后直接调用**

```powershell
# 前端生产构建
$env:NODE_ENV='production'; npx vite build --config vite.config.ts

# 后端生产构建
$env:NODE_ENV='production'; npx nest build

# 前端开发服务器
$env:NODE_ENV='development'; npx vite --config vite.config.ts
```

> 已实测：`npm install`、`npm run type:check`（前后端）、`$env:NODE_ENV='production'; npx vite build` 在 Windows + Node 22 下均可正常完成。
| Windows 上 `npm run dev` 报 sh 脚本错误 | `dev` 指向 shell 脚本 | 用 `npm run dev:server` 与 `npm run dev:client` 分别启动 |

---

## 七、生产部署

```bash
npm run build      # 产出 dist/
npm run start      # NODE_ENV=production node main.js
```

- 建议用 `pm2` / `systemd` 守护进程
- 前面挂 Nginx 反代，注意 **SSE 不要缓冲**：

  ```nginx
  location /api/ {
      proxy_pass http://127.0.0.1:3000;
      proxy_http_version 1.1;
      proxy_set_header Connection '';
      proxy_buffering off;          # 关键：否则流式输出会卡住
      proxy_read_timeout 300s;
      proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  }
  ```

- 生产环境把 `LOG_REQUEST_BODY` / `LOG_RESPONSE_BODY` 设为 `false`
