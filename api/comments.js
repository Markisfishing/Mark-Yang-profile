// 留言板 API（Vercel Function）
//   GET    /api/comments        列出公開的留言，不用登入；有登入的話每則多標 mine（是不是我的）
//   POST   /api/comments        留一則，要登入
//   PATCH  /api/comments/:id    改自己的留言，要登入而且是作者
//   DELETE /api/comments/:id    刪自己的留言（真的刪掉），要登入而且是作者
// 網址就是檔案位置：api/comments.js → /api/comments；/api/comments/:id 由 vercel.json 轉到這支
//
// 權限：沒登入的寫、改、刪回 401「請先登入」；登入了但不是作者回 403「這則留言不是你的」
// 「這是誰」只在 api/_auth.js 問（token 從 Authorization: Bearer 拿），這裡只認它的回傳值
// 作者（author_id）一律用登入者的 id 填，前端送來的不算數；加登入之前的舊留言沒有作者，誰都不能改
//
// 留言存在 Supabase（Postgres）的 comments 資料表，資料表結構與 RLS 政策在 supabase/migrations/。
// 新增、修改只能走這支 API：登入者的 token 在資料庫沒有 insert／update 權限
//   （否則可以跳過下面的防洗版、封鎖名單與清理直接寫進去），檢查都過了才用伺服器金鑰寫入，作者由伺服器填；
// 刪除用「帶著登入者身分」的連線，資料庫的政策會再擋一次；
// 讀列表、防洗版、封鎖名單這些伺服器自己的工作，用只在後端的 SUPABASE_SECRET_KEY（不進前端、不進 git）
//
// 管理留言（在 Supabase 後台 Table Editor 操作）：
//   下架：comments 表把 status 改成 hidden（改回 visible 就恢復），公開列表只顯示 visible
//   封鎖：把那則留言的 ip_hash 加到 blocked_sources 表，那個來源之後送不出留言
//   通知：設定 DISCORD_WEBHOOK_URL 後，每則新留言都會發到 Discord（見 api/_notify.js）
const { createClient } = require("@supabase/supabase-js");
const { notifyNewComment } = require("./_notify.js");
const { whoIs } = require("./_auth.js");
const { ipHashOf } = require("./_rate-limit.js");
const { requireEnv } = require("./_config.js");

// ── 欄位規則 ─────────────────────────────────────────
// 一則留言只有四格：id 和 createdAt 由資料庫產生，name 和 body 由使用者送
// 長度用「字」算（[...text].length），中文、emoji 都算一個字；資料表的 check 也是同樣的上限
const FIELDS = {
  name: { label: "暱稱", max: 20 },
  body: { label: "留言內容", max: 200 }
};
const ALLOWED_METHODS = ["GET", "POST", "PATCH", "DELETE"];
const MAX_BODY_BYTES = 4000;   // 兩個欄位加起來最多兩百多個字，超過這個大小一定是亂送的
const LIST_LIMIT = 100;        // 一次最多列出最新的 100 則

// ── 防洗版規則 ───────────────────────────────────────
// 同一個來源（IP 雜湊）：兩則之間至少隔 30 秒、一小時最多 5 則；同樣的內容一小時內只能出現一次
// 計數存在資料庫，Vercel 開幾個實例都算同一份
const RATE_LIMITS = [
  { windowMs: 30 * 1000, max: 1 },
  { windowMs: 60 * 60 * 1000, max: 5 }
];
const DUPLICATE_WINDOW_MS = 60 * 60 * 1000;
const MAX_LINKS = 1;           // 留言最多一個網址，塞一堆連結的幾乎都是廣告
const HONEYPOT_FIELD = "website";  // 隱藏欄位：真人看不到不會填，機器人常把每一格都填滿

// ── 資料存放：Supabase ───────────────────────────────
// 兩種連線，第一次用到才建立，之後同一支程式重複使用：
//   getPublicDb()  公開金鑰：沒登入的人讀公開留言；資料庫的欄位權限與 RLS 照「沒登入的人」擋
//   getDb()        伺服器金鑰：新增、修改、防洗版、封鎖名單，以及登入者要算 mine 時讀 author_id
// 少了設定就丟出 ConfigError（回 503），伺服器印出少了哪一個、那是幹嘛的（見 api/_config.js）
const DB_OPTIONS = { auth: { persistSession: false, autoRefreshToken: false } };
let supabase = null;
let publicSupabase = null;
function getDb() {
  if (supabase) return supabase;
  const { SUPABASE_URL, SUPABASE_SECRET_KEY } = requireEnv("SUPABASE_URL", "SUPABASE_SECRET_KEY");
  supabase = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, DB_OPTIONS);
  return supabase;
}
function getPublicDb() {
  if (publicSupabase) return publicSupabase;
  const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } = requireEnv("SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY");
  publicSupabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, DB_OPTIONS);
  return publicSupabase;
}

// 資料庫的欄位叫 created_at，回給前端時換成 createdAt，前端不用管資料庫怎麼命名
// author_id 只在伺服器裡用來算 mine，不回給前端：回了等於公開「哪些留言是同一個人寫的」
const COLUMNS = "id, name, body, created_at";
const toComment = (row, userId = null) => ({
  id: row.id,
  name: row.name,
  body: row.body,
  createdAt: row.created_at,
  mine: Boolean(userId && row.author_id === userId)
});

// 沒登入：用公開金鑰讀（讀不到 author_id，也不需要）；有登入：用伺服器金鑰多讀 author_id 算 mine
async function listComments(userId) {
  const { data, error } = await (userId ? getDb() : getPublicDb())
    .from("comments")
    .select(userId ? `${COLUMNS}, author_id` : COLUMNS)
    .eq("status", "visible")
    .order("created_at", { ascending: false })
    .limit(LIST_LIMIT);
  if (error) throw dbError(error);
  return data.map((row) => toComment(row, userId));
}

// 新增：防洗版、封鎖、清理都檢查過了才呼叫；登入者的 token 沒有 insert 權限，所以用伺服器的連線寫，
// author_id 一律是登入者本人，前端送什麼都不算數
async function addComment(user, name, body, ipHash) {
  const { data, error } = await getDb()
    .from("comments")
    .insert({ name, body, ip_hash: ipHash, author_id: user.id })
    .select(COLUMNS)
    .single();
  if (error) throw dbError(error);
  return toComment({ ...data, author_id: user.id }, user.id);
}

// 找出要改、刪的那一則（只找公開的；下架的對外就是不存在）
async function findComment(id) {
  const { data, error } = await getDb()
    .from("comments")
    .select("id, author_id")
    .eq("id", id)
    .eq("status", "visible")
    .maybeSingle();
  if (error) throw dbError(error);
  return data;
}

// 改：伺服器已經判斷過是作者、內容也清理驗證過；登入者的 token 沒有 update 權限，所以用伺服器的連線寫，
// 條件再加上 author_id = 登入者，萬一中間作者變了也只會改到零筆
// 刪：用登入者自己的連線，資料庫的政策再擋一次
// 改到、刪到零筆都當成 403，不假裝成功
async function updateComment(user, id, changes) {
  const { data, error } = await getDb().from("comments").update(changes)
    .eq("id", id).eq("author_id", user.id).eq("status", "visible").select(COLUMNS);
  if (error) throw dbError(error);
  if (!data.length) throw DENY.forbidden();
  return toComment({ ...data[0], author_id: user.id }, user.id);
}

async function deleteComment(user, id) {
  const { data, error } = await user.db.from("comments").delete().eq("id", id).select("id");
  if (error) throw dbError(error);
  if (!data.length) throw DENY.forbidden();
}

// 這個來源有沒有在封鎖名單上（blocked_sources 表）
async function isBlocked(ipHash) {
  const { data, error } = await getDb().from("blocked_sources").select("ip_hash").eq("ip_hash", ipHash).limit(1);
  if (error) throw dbError(error);
  return data.length > 0;
}

// 檢查同一個來源是不是送太快、或重送一樣的內容；沒問題回 null，有問題回要拋出的錯誤
async function checkSpam(ipHash, body) {
  const now = Date.now();
  const longest = Math.max(...RATE_LIMITS.map((rule) => rule.windowMs));
  const since = new Date(now - Math.max(longest, DUPLICATE_WINDOW_MS)).toISOString();

  const [recent, duplicate] = await Promise.all([
    getDb().from("comments").select("created_at")
      .eq("ip_hash", ipHash).gte("created_at", since)
      .order("created_at", { ascending: false }).limit(Math.max(...RATE_LIMITS.map((rule) => rule.max))),
    getDb().from("comments").select("id")
      .eq("body", body).gte("created_at", new Date(now - DUPLICATE_WINDOW_MS).toISOString()).limit(1)
  ]);
  if (recent.error) throw dbError(recent.error);
  if (duplicate.error) throw dbError(duplicate.error);

  // 每條規則：視窗內的則數到上限，就要等到「視窗內最舊那則」滑出視窗才能再送
  const times = recent.data.map((row) => Date.parse(row.created_at));
  let waitMs = 0;
  for (const { windowMs, max } of RATE_LIMITS) {
    const inWindow = times.filter((time) => now - time < windowMs);
    if (inWindow.length >= max) waitMs = Math.max(waitMs, inWindow[max - 1] + windowMs - now);
  }
  if (waitMs > 0) {
    const retryAfter = Math.ceil(waitMs / 1000);
    const wait = retryAfter >= 60 ? `${Math.ceil(retryAfter / 60)} 分鐘` : `${retryAfter} 秒`;
    return spamError(429, "rateLimited", `留言送得太快了，請 ${wait}後再試`, { retryAfter });
  }
  if (duplicate.data.length) return spamError(409, "duplicate", "這則留言剛剛已經有人送過了");
  return null;
}

// ── 權限 ─────────────────────────────────────────────
// 兩種「不行」各寫一次，其他地方都用這裡的
//   401：你沒有表明身分（沒登入，或 token 是壞的、過期的）
//   403：知道你是誰，但這則不是你的（包括沒有作者的舊留言）
const DENY = {
  unauthenticated: () => publicError(401, "請先登入"),
  forbidden: () => publicError(403, "這則留言不是你的")
};

// 寫入都要先登入：沒登入直接 401
async function requireUser(req) {
  const user = await whoIs(req);
  if (!user) throw DENY.unauthenticated();
  return user;
}

// 改、刪只有作者可以；沒有作者（author_id 是空的）的舊留言誰都不行
function canModify(user, comment) {
  return Boolean(comment.author_id) && comment.author_id === user.id;
}

// 留言編號從網址拿：/api/comments/12（也接受 ?id=12），只收正整數；
// 其他一律 400，不會被當成查詢條件送進資料庫
function commentIdOf(req) {
  const { pathname, searchParams } = new URL(req.url, "http://localhost");
  const raw = /^\/api\/comments\/([^/]+)\/?$/.exec(pathname)?.[1] ?? searchParams.get("id") ?? "";
  if (!/^[1-9]\d{0,14}$/.test(raw)) throw publicError(400, "留言編號（id）必須是正整數");
  return Number(raw);
}

function spamError(statusCode, reason, message, extra = {}) {
  const error = publicError(statusCode, message);
  error.payload = { reason, ...extra };
  return error;
}

// 資料庫的原始錯誤只印在伺服器的 log，回給使用者的是看得懂、不洩漏細節的中文
function dbError(error) {
  console.error("Supabase 錯誤：", error.message);
  return publicError(502, "資料庫暫時連不上，請稍後再試");
}

// ── 入口：依方法分給不同的處理 ─────────────────────────
module.exports = async function handler(req, res) {
  let status = 500;
  try {
    if (req.method === "GET") {
      // 讀不用登入；有帶 token 的話認得是誰，才標得出 mine
      const user = await whoIs(req).catch(() => null);
      const comments = await listComments(user?.id);
      status = 200;
      return sendJson(res, status, { comments });
    }

    if (req.method === "POST") {
      // 先問是誰：沒登入連內容都不用看，直接 401
      const user = await requireUser(req);
      const input = cleanInput(await readJson(req));
      const fieldErrors = validate(input);
      if (fieldErrors.length) {
        status = 400;
        // problems 是給人看的中文原因；fieldErrors 讓頁面標出是哪一格，英文介面也能自己換成英文
        const problems = fieldErrors.map((e) => e.message);
        return sendJson(res, status, { error: problems[0], problems, fieldErrors });
      }

      // 隱藏欄位有填：當成機器人，不存，也不說原因
      if (input[HONEYPOT_FIELD]) {
        status = 400;
        return sendJson(res, status, { error: "送出失敗，請重新整理頁面再試" });
      }

      const { name, body } = input;
      const ipHash = ipHashOf(req);
      // 被封鎖的來源：只說「無法留言」，不說被封鎖，免得對方換個方式再來
      if (await isBlocked(ipHash)) throw spamError(403, "blocked", "目前無法留言");
      const spam = await checkSpam(ipHash, body);
      if (spam) throw spam;

      // 只取 name、body；前端多送的 author_id 之類一律不理，作者用登入者的 id
      const comment = await addComment(user, name, body, ipHash);
      // 等通知送出再回應（最多 3 秒）：Vercel 回應送出後程式可能就被暫停，通知會發不出去
      await notifyNewComment(comment, ipHash);
      status = 201;
      return sendJson(res, status, { comment });
    }

    // ── 改、刪：只有作者 ─────────────────────────────
    // 順序：沒登入 401 → 編號不對 400 → 找不到 404 → 不是作者 403 → 內容不合格 400
    if (req.method === "PATCH" || req.method === "DELETE") {
      const user = await requireUser(req);
      const id = commentIdOf(req);
      const target = await findComment(id);
      if (!target) throw publicError(404, `找不到留言 #${id}`);
      if (!canModify(user, target)) throw DENY.forbidden();

      if (req.method === "PATCH") {
        const input = cleanInput(await readJson(req));
        const fieldErrors = validate(input, { partial: true });
        if (fieldErrors.length) {
          status = 400;
          const problems = fieldErrors.map((e) => e.message);
          return sendJson(res, status, { error: problems[0], problems, fieldErrors });
        }
        const changes = {};
        for (const field of Object.keys(FIELDS)) if (field in input) changes[field] = input[field];
        const comment = await updateComment(user, id, changes);
        status = 200;
        return sendJson(res, status, { comment });
      }

      // 作者自己刪：真的從資料庫刪掉（用不到的就不留著）；管理者下架另外走 Discord 指令
      await deleteComment(user, id);
      status = 204;
      res.statusCode = status;
      res.setHeader("Cache-Control", "no-store");
      return res.end();
    }

    // 網址對、方法不對：回 405，並在 Allow 標頭與訊息裡說出可以用哪些方法
    status = 405;
    res.setHeader("Allow", ALLOWED_METHODS.join(", "));
    return sendJson(res, status, {
      error: `不支援 ${req.method}，這條網址只能用 ${ALLOWED_METHODS.join("、")}`,
      allowed: ALLOWED_METHODS
    });
  } catch (error) {
    // 送來的不是合法 JSON、或太大：是送的人的問題，回 4xx 和看得懂的原因；
    // 資料庫連不上回 502／503；其他才是伺服器自己出錯
    // 送太快（429）、重複（409）也走這裡，payload 帶 reason 讓頁面換成對應語言
    status = error.statusCode || 500;
    if (!error.statusCode) console.error(error);
    if (error.payload?.retryAfter) res.setHeader("Retry-After", String(error.payload.retryAfter));
    return sendJson(res, status, { error: error.publicMessage || "伺服器出錯了，請稍後再試", ...error.payload });
  } finally {
    // 每個請求在終端機印一行：方法、網址、狀態碼。出問題時看這一行就知道請求有沒有送到後端
    console.log(`${req.method} ${req.url} → ${status}`);
  }
};

// ── 清理：先把看不到、會撐版的字元處理掉，再驗證與存檔 ─────────
// 統一換行、去掉控制字元與零寬字元（看不到卻會算進字數、也能拿來繞過重複檢查）
// 留言最多連續空一行（不讓一則留言用一堆空行撐得很長），暱稱不能換行，連續空白縮成一個
// 200D（零寬連字）不刪：emoji 家族、膚色組合靠它接起來
const INVISIBLE = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u200B-\u200C\u200E-\u200F\u2028-\u202E\u2060-\u2064\uFEFF]/g;
function cleanText(text, { multiline }) {
  let value = text.normalize("NFC").replace(/\r\n?/g, "\n").replace(INVISIBLE, "");
  value = multiline
    ? value.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n")
    : value.replace(/\s+/g, " ");
  return value.trim();
}

function cleanInput(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return input;
  const output = { ...input };
  if (typeof input.name === "string") output.name = cleanText(input.name, { multiline: false });
  if (typeof input.body === "string") output.body = cleanText(input.body, { multiline: true });
  return output;
}

// ── 驗證：每個欄位都要說得出哪裡錯 ─────────────────────
// 回傳 [{ field, reason, max, message }]；reason 是 empty（空白）、tooLong（超過上限）或 tooManyLinks（網址太多）
function validate(input, { partial = false } = {}) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return [{ field: null, reason: "invalid", message: "送來的資料要是一個物件，包含暱稱（name）和留言內容（body）" }];
  }
  const errors = [];
  // 修改（partial）時只檢查有送來的欄位，但至少要改一個
  if (partial && !Object.keys(FIELDS).some((field) => field in input)) {
    return [{ field: null, reason: "empty", message: "至少要送暱稱（name）或留言內容（body）其中一個" }];
  }
  for (const [field, { label, max }] of Object.entries(FIELDS)) {
    if (partial && !(field in input)) continue;
    const value = input[field];
    const length = typeof value === "string" ? [...value.trim()].length : 0;
    if (!length) {
      errors.push({ field, reason: "empty", max, message: `${label}不能空白` });
    } else if (length > max) {
      errors.push({ field, reason: "tooLong", max, message: `${label}最多 ${max} 個字，現在是 ${length} 個字` });
    }
  }
  // 連結太多的幾乎都是廣告：只在內容本身沒其他問題時才檢查
  if (!errors.some((e) => e.field === "body") && typeof input.body === "string") {
    const links = (input.body.match(/https?:\/\/|www\./gi) || []).length;
    if (links > MAX_LINKS) {
      errors.push({ field: "body", reason: "tooManyLinks", max: MAX_LINKS, message: `留言最多放 ${MAX_LINKS} 個網址` });
    }
  }
  return errors;
}

// ── 讀取請求內容 ─────────────────────────────────────
function readJson(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    let tooLarge = false;
    req.on("data", (chunk) => {
      if (tooLarge) return;  // 超過就不再收，但不切斷連線，才回得了 413
      raw += chunk;
      if (raw.length > MAX_BODY_BYTES) {
        tooLarge = true;
        reject(publicError(413, "送來的內容太大了"));
      }
    });
    req.on("end", () => {
      if (tooLarge) return;
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(publicError(400, "送來的內容不是合法的 JSON"));
      }
    });
    req.on("error", reject);
  });
}

// ── 回應 ─────────────────────────────────────────────
function sendJson(res, status, data) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  // 留言會變，不要讓瀏覽器或 CDN 快取舊的清單
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(data));
}

function publicError(statusCode, publicMessage) {
  const error = new Error(publicMessage);
  error.statusCode = statusCode;
  error.publicMessage = publicMessage;
  return error;
}
