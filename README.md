# Mark Yang｜AI Application Engineering Portfolio

這是楊祐瑜（Mark Yang）的 AI 應用工程實習作品集，展示 AI Agent、資料處理、機器學習、程式學習診斷，以及目前正在學習的自動化與前後端開發成果。

## 線上作品集

- Website：[mark-yang-profile.vercel.app](https://mark-yang-profile.vercel.app/)
- GitHub：[Markisfishing/Mark-Yang-profile](https://github.com/Markisfishing/Mark-Yang-profile)（目前為私人 repository，僅本人可開啟）

## 作品集特色

- AI Profile Agent：可詢問個人專案、技能、學習方向與聯絡方式
- CodeMind：整合 VS Code 學生端、Teacher Web、Backend API、AI 輔導與弱點診斷的程式學習平台
- QSearch SNA：社群貼文爆紅預測與內容策略分析專案
- 中英文切換與響應式手機版介面
- 整合 AI Agent、資料處理、模型成果與個人履歷資訊

## CodeMind 工程範圍

角色：主要開發者，負責 Teacher Web、Backend 教學流程與弱點診斷整合。

- 教師端與後端：課程、班級、教材、題庫、作業、即時課堂、學生學習歷程，以及教師、班級與學生資料的權限隔離
- AI 輔導與教師介入：蘇格拉底式提示、Agent 協助層級、教材引用、教師提示與洩題防護
- 弱點診斷：知識圖譜、R-GCN、GraphCodeBERT 特徵、FastAPI 推論、資料切分、消融實驗與可重現測試
- 四個整合子系統：Teacher Web、Backend API、VS Code Extension、Diagnosis Service
- 教學流程：教師出題 → 學生作答 → 執行紀錄 → 弱點診斷 → 教師介入
- 品質驗證：pytest、Vitest、Playwright E2E、權限隔離與 Agent 驗收

團隊分工：Agent Twin 最初構想與早期學生端流程由團隊成員提出；我負責後續平台化、教學功能、診斷模型、前後端整合與驗收測試。

## 使用技術

- HTML、CSS、JavaScript
- Vue 3 + Vite（共用元件與多頁打包）
- Node.js API
- Groq / OpenAI API
- GitHub 與 Vercel
- Prompt design、LLM workflow、AI Agent

## 專案結構

```text
index.html              首頁（首頁、作品集、關於我、AI 助理四個分頁）
tools/
├── llm-cost.html       LLM API 成本估算器
└── apod.html           NASA 每日一天文圖
src/
├── main.js             找出 data-component 掛載點並掛上 Vue 元件
├── components/         SiteNav、ProjectCard、ProjectCardList
└── data/cards.js       作品卡資料
public/
├── app.js              中英切換、聊天、截圖輪播
├── assets/
└── styles/
    ├── design-tokens.css
    └── main.css
api/
├── chat.js
└── apod.js
component-inventory.md  元件清單
vite.config.mjs
server.js
vercel.json
```

## 本機執行

### 安裝套件

```bash
npm install
```

### 設定環境變數

請建立 `.env.local`，填入實際 API 金鑰。金鑰不應提交到 GitHub。

```env
AI_PROVIDER=groq
GROQ_API_KEY=your-groq-api-key
```

若使用 OpenAI，可改用：

```env
AI_PROVIDER=openai
OPENAI_API_KEY=your-openai-api-key
AI_MODEL=your-openai-model
```

### 啟動網站

```bash
npm run dev
```

啟動後開啟 <http://localhost:5173>。AI 聊天與 APOD 的 `/api/*` 由 Vite 伺服器直接提供，不用另外開伺服器。

AI 聊天 `/api/chat` 有頻率限制：同一來源（IP 雜湊）每分鐘 10 次、每天 100 次，全站每天 1000 次，超過回 429。計數存在 Supabase 的 `rate_limits` 表，要先在 SQL Editor 執行 `supabase/migrations/20261217010000_rate_limits.sql`；還沒執行或連不上時不擋、只在伺服器 log 記一行。

### 打包與預覽

```bash
npm run build
npm run preview
```

`npm run build` 會打包到 `dist/`，`npm run preview` 用打包好的檔案開在 <http://localhost:4173>。也可以在打包後用 `npm start`，以 `server.js` 在 <http://localhost:3000> 提供 `dist/`。

## 更新履歷 PDF

網站「下載履歷」的檔案是 `public/assets/mark-yang-resume.pdf`，由 `resume/resume.html` 產生。修改 HTML 後執行：

```bash
npm run resume:pdf
```

腳本會用本機的 Edge 或 Chrome 無頭模式轉檔（找不到時可用環境變數 `CHROME_PATH` 指定）。這是公開版履歷，不放性別、年齡、完整地址、出生日期，也不附證照與成績單掃描檔。

## 留言板管理

留言存在 Supabase 的 `comments` 資料表（結構在 `supabase/migrations/`），目前直接在 Supabase 後台的 Table Editor 管理：

| 要做的事 | 怎麼做 |
|---|---|
| 下架一則留言 | `comments` 表把那則的 `status` 改成 `hidden`，`hidden_at` 會自動記下時間 |
| 恢復公開 | `status` 改回 `visible` |
| 封鎖某個來源 | 把那則留言的 `ip_hash` 加到 `blocked_sources` 表（`reason` 可寫原因），之後那個來源送留言會被擋下 |
| 解除封鎖 | 刪掉 `blocked_sources` 裡那一列 |
| 永久刪除 | 在 `comments` 表刪掉那一列（救不回來，建議先用下架） |

### 登入與權限

留言板用 Supabase Auth 的 email＋密碼登入。沒有帳號的訪客可以在留言板直接註冊（密碼至少 8 個字），註冊完直接登入（Supabase 後台的 Confirm email 已關閉，不寄確認信）；email 只存在 Supabase 的 `auth.users`，不抄到 `comments`，也不會公開。測試一律用 `@example.com` 的假帳號，在 Supabase 後台 Authentication → Users 直接建立。

Supabase 後台的設定：Authentication → Sign In / Providers 的 Confirm email 關閉；Authentication → URL Configuration 的 Site URL 設成正式網址、Redirect URLs 加上 `https://mark-yang-profile.vercel.app/guestbook` 與本機的 `http://localhost:5173/guestbook`。之後若要打開 Confirm email，免費方案內建的寄信服務只寄得到專案成員的信箱，得先在 Authentication → Emails → SMTP Settings 設定自己的寄信服務，一般訪客才收得到確認信；前端已經處理「請到信箱點確認信」的情況，不用改程式。

| 動作 | 沒登入 | 登入、不是作者 | 登入、是作者 |
|---|---|---|---|
| 看留言 `GET /api/comments` | 可以 | 可以 | 可以（自己的那幾則 `mine: true`） |
| 留言 `POST /api/comments` | 401「請先登入」 | 可以 | 可以 |
| 改 `PATCH /api/comments/:id` | 401 | 403「這則留言不是你的」 | 可以 |
| 刪 `DELETE /api/comments/:id` | 401 | 403 | 可以（真的刪掉） |

- 「這個 token 是誰」只在 `api/_auth.js` 問；token 從 `Authorization: Bearer <token>` 拿，壞掉或過期一律 401。
- 作者 `author_id` 由伺服器照登入者填，前端送的不算數；回應裡只有 `mine`，不回 `author_id` 或 email。
- 加登入之前的舊留言沒有作者，誰都不能改、刪（只能由管理者在 Discord 或後台下架）。
- 資料庫也擋一次（`supabase/migrations/20261210000000_comments_author_and_policies.sql`）：讀只看得到公開留言、讀不到 `ip_hash` 與 `author_id`；刪除只限作者本人。直接拿公開金鑰打 `/rest/v1/comments` 也改不了別人的。
- 新增、修改只能走 API（`supabase/migrations/20261217000000_comments_writes_through_api_only.sql`）：登入者的 token 在資料庫沒有 insert／update 權限，否則可以跳過 API 的防洗版、封鎖名單與內容清理直接寫入；API 檢查完才用伺服器金鑰寫，作者照登入者填。
- 前端登入用的 `VITE_SUPABASE_URL`、`VITE_SUPABASE_KEY`（publishable key，本來就公開）放在 `.env.local` 與 Vercel 環境變數；改了要重新建置才會生效。

### 新留言通知（Discord）

1. Discord 頻道 → 編輯頻道 → 整合 → Webhook → 新增，複製 Webhook 網址
2. 加到 Vercel 環境變數 `DISCORD_WEBHOOK_URL`（Production），本機要測試就加到 `.env.local`
3. 重新部署後，每則新留言都會發到那個頻道，附上留言 id、`ip_hash`（封鎖用）與 Supabase 後台連結

沒設定 `DISCORD_WEBHOOK_URL` 時不會通知，留言功能照常運作。

### 從 Discord 管理留言

新留言通知用的 Webhook 只能把訊息送進 Discord，不能接收指令。要從 Discord 控制留言，另外建立一個 Discord Application，使用 Slash Commands 呼叫 `/api/discord-interactions`。

#### Supabase

先在 Supabase SQL Editor 執行 `supabase/migrations/20261128000000_moderation_audit_logs.sql`，新增 Discord 管理操作紀錄表。

#### Discord Application

1. 到 [Discord Developer Portal](https://discord.com/developers/applications) 建立 Application，在 General Information 複製 `Application ID` 與 `Public Key`。
2. 在 Bot 頁面建立 Bot 並複製 Bot Token。Bot Token 只放在本機 `.env.local`，不要放到前端或 Git，也不需要放到 Vercel。
3. 將 Application 加入目標 Server，至少授權 `applications.commands` scope；需要用註冊腳本時一併授權 `bot` scope。
4. 在 Installation → Interactions Endpoint URL 填入：

   ```text
   https://你的正式網域/api/discord-interactions
   ```

#### Vercel 環境變數

在 Vercel Production 設定以下變數：

```text
DISCORD_PUBLIC_KEY=Discord Application 的 Public Key
DISCORD_GUILD_ID=允許管理指令的 Server ID
DISCORD_MODERATOR_USER_IDS=管理員 User ID，可用逗號分隔多個
DISCORD_MODERATOR_ROLE_IDS=管理員 Role ID，可用逗號分隔多個
```

`DISCORD_MODERATOR_USER_IDS` 和 `DISCORD_MODERATOR_ROLE_IDS` 至少設定一個。管理權限由後端再次檢查，不只依賴 Discord 介面是否顯示指令。設定後重新部署 Vercel。

#### 註冊 Slash Commands

本機 `.env.local` 另外設定註冊指令所需的三個值：

```text
DISCORD_APPLICATION_ID=Discord Application ID
DISCORD_GUILD_ID=目標 Server ID
DISCORD_BOT_TOKEN=Discord Bot Token
```

在專案根目錄執行：

```bash
npm run discord:register
```

目前提供的指令是：

| 指令 | 用途 |
|---|---|
| `/comment recent` | 查看最近 10 則留言與留言 id |
| `/comment hide id` | 下架留言，`hidden_at` 會自動記錄 |
| `/comment restore id` | 恢復留言公開顯示 |
| `/comment block id reason` | 依留言的 `ip_hash` 封鎖來源 |
| `/comment unblock ip_hash` | 解除來源封鎖 |
| `/comment info id` | 查看留言內容與目前狀態 |

管理指令回覆只有執行者看得到；留言內容中的 `@everyone` 也不會觸發 Discord 標記。所有下架、恢復、封鎖與解除封鎖操作會寫入 `moderation_audit_logs`。

## 我的貢獻

- 負責作品集網站的內容規劃、介面實作與雙語文案整理
- 擔任 CodeMind 主要開發者，負責 Teacher Web、Backend 教學流程、AI 教學政策、診斷模型及跨系統整合
- 完成 AI Profile Agent 的 Prompt、API 串接與純文字回答流程
- 整理 CodeMind 與 QSearch SNA 的專案成果、技術內容與可展示證據
- 持續學習 n8n、AI Agent workflow、前端與後端開發

## 未來規劃

- 增加更多 AI 與資料處理專案案例
- 串接 n8n 自動化流程
- 強化 AI Profile Agent 的回答品質與資料管理
- 持續完善前後端與資料庫整合

## 聯絡方式

- Email：y7632457@gmail.com
- GitHub：[Markisfishing](https://github.com/Markisfishing)

## NASA APOD 工具的實作細節

頁面上只留給訪客看的說明，下面這些技術細節記在這裡：

- APOD 官網搬到 science.nasa.gov 之後，官方 API 常回 NASA 標誌而不是當天的圖；這時 `api/apod.js` 會改從 science.nasa.gov 的文章取得同一天的內容。
- NASA 金鑰只放在伺服器端（`.env.local` 與 Vercel 環境變數），不會出現在網頁原始碼裡。
- 查過的日期會先存在瀏覽器分頁裡，再看一次不會再打 API。
