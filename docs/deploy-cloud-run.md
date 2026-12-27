# Wisora 部署到 Google Cloud Run（Antigravity Apps / `.cloud.run`）指南

本项目已适配 **单服务同域部署** 模式：由 NestJS 后端同时提供 `/api/*` 接口、`/chat`（Socket.IO）实时通道以及前端 SPA 静态资源（`public/`），只需 **1 个 `.cloud.run` 域名**，兼容 **Google Cloud Starter Tier 免费层（免信用卡）**。

---

## 一、上线前准备：外部公网 PostgreSQL

推荐免费托管 PostgreSQL（二选一即可，均支持标准 `DATABASE_URL` 连接串）：

- **Neon**（https://neon.tech）或 **Supabase**（https://supabase.com）
- 注册并新建一个 PostgreSQL 数据库，复制它的连接串（形如 `postgresql://USER:PASSWORD@HOST:5432/DB_NAME?sslmode=require`）。
- 如需先在本地初始化表结构，可在本地 `backend/` 目录临时指定该 `DATABASE_URL` 执行：
  ```powershell
  $env:DATABASE_URL="你的公网PostgreSQL连接串"
  pnpm --dir backend exec prisma migrate deploy
  ```
  （也可以在 Remote 会话部署时让远程代理执行迁移。）

---

## 二、推送最新代码到 GitHub

请先确认并提交当前工作区的改动，推送到你的 GitHub 仓库（`Aetly-Chen/wisora` 的 `main` 分支）：

```powershell
git status
git add .
git commit -m "feat: 适配 Cloud Run 单服务同域托管与打包脚本"
git push origin main
```

> ⚠️ `.env`、`backend/.env`、`frontend/.env.*` 与 `deploy/` 均已加入 `.gitignore`，**切勿将任何真实密钥提交到 Git**。

---

## 三、切到 Antigravity Remote 一键部署上线

1. 在 **Antigravity App**（或网页版 https://antigravity.google.com）中，将顶部运行环境从 **This Computer** 切换为 **Remote**。
2. 确认当前登录的是个人 **Google AI Pro** 或 **Google AI Ultra** 账号，并选择仓库 `Aetly-Chen/wisora`（分支 `main`）。
3. 在对话中粘贴下面这段部署指令（把 `你的子域名` 换成你想抢注的 `.cloud.run` 名称，6–63 位小写字母/数字/连字符）：

```text
请帮我将当前仓库部署到 Google Cloud Run（使用 Antigravity Apps 免费 Starter Tier），并绑定自定义域名 <你的子域名>.cloud.run：
1. 在云端环境运行 `node scripts/build-cloudrun.mjs`，构建产出完整的单服务预构建目录 `deploy/cloudrun`（内含 dist/、public/、扁平 node_modules/、start.cjs 与 .gcloudignore）。
2. 使用 Node.js 22/24 运行时将 `deploy/cloudrun` 目录部署为一个 Cloud Run 服务（启动命令为 `npm start`，监听 `0.0.0.0:${PORT:-8080}`）。
3. 部署前请提示我配置下面必需的环境变量，并在拿到 DATABASE_URL 后运行一次 `npx prisma migrate deploy` 初始化数据库表。
4. 完成后映射 `<你的子域名>.cloud.run` 并返回可访问的 HTTPS 地址。
```

4. 对话中弹出 **Google Cloud: Antigravity Apps** 卡片时，点击 **Add / Sign in**，用同一 Google 个人账号授权并同意 Starter Tier 服务条款即可。

---

## 四、云端环境变量清单

完整模板见 [backend/.env.example](../backend/.env.example)。

### 必填环境变量
| 变量名 | 说明 |
| --- | --- |
| `DATABASE_URL` | 外部公网 PostgreSQL 连接串（带 `?sslmode=require`） |
| `JWT_ACCESS_SECRET` | Access Token 签名密钥（建议 32 位以上随机串） |
| `JWT_REFRESH_SECRET` | Refresh Token 签名密钥（建议与 Access 不同） |
| `OPENAI_API_KEY` | 对话模型 API Key |
| `OPENAI_BASE_URL` | 对话模型接口地址（如 `https://api.openai.com/v1` 或兼容中转地址） |
| `CHAT_MODEL_NAME` | 默认对话模型名称 |

### 推荐 / 按需填写
| 变量名 | 说明 |
| --- | --- |
| `MAIL_HOST` / `MAIL_PORT` / `MAIL_USER` / `MAIL_PASSWORD` / `MAIL_FROM` | SMTP 发信配置（用于注册邮箱验证码与找回密码） |
| `CHAT_MODEL_OPTIONS` / `CHAT_MODEL_TEMPERATURE` / `CHAT_STREAM_TIMEOUT_MS` | 模型可选列表、温度与流式超时 |
| `EMBEDDING_API_KEY` / `EMBEDDING_BASE_URL` / `EMBEDDING_MODEL` / `EMBEDDING_DIMENSIONS` | 向量嵌入模型配置（如启用检索功能） |
| `REDIS_HOST` / `REDIS_PORT` / `REDIS_PASSWORD` | 可选；未配置时后端会自动降级运行（仅限流与热缓存失效） |
| `API_PREFIX` | 默认 `api`，单服务同域托管请保持默认不要改动 |

---

## 五、后续更新与注意事项

1. **后续更新代码**：本地修改并 `git push origin main` 后，回到 Antigravity **Remote** 会话对代理说：
   > 「拉取最新 `main` 分支，重新运行 `node scripts/build-cloudrun.mjs`，并重新部署 `deploy/cloudrun` 到原来的 Cloud Run 服务。」
2. **文件上传存储**：Cloud Run 容器文件系统是临时存储（`start.cjs` 在 Cloud Run 下默认将 `UPLOAD_DIR` 指向 `/tmp/wisora-uploads`），实例空闲缩容到 0 或重新发版后会清空本地上传文件；后续正式长期运营建议将 `StorageService` 切换为对象存储（如 Cloudflare R2 / GCS / 阿里云 OSS）。
3. **单实例与冷启动**：Starter Tier 默认单实例且空闲会缩容至 0，无人访问一段时间后首次打开可能有 2–5 秒冷启动延迟，Socket.IO 客户端会自动重连。
