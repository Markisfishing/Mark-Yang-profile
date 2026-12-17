// 健康檢查：GET /api/health（Vercel Function；本機 npx vercel dev、Vite 與冒煙測試都掛同一支）
//
// 不只回「我很好」：真的去資料庫數一次公開留言 —— 連得上、表在、而且讀得到，才回 ok。
//   200 { ok: true, comments: 12 }                         一切正常
//   503 { ok: false, error: "...", missing: ["SUPABASE_URL"] }  少了設定（只有名稱，不會有值）
//   503 { ok: false, error: "資料庫連不上" }                 連不上資料庫（多半是 Supabase 暫停了）
// 部署綠燈不代表它會動：每次上線之後打一次這條，冒煙測試也打這條；Vercel Cron 也定期打它，讓 Supabase 不會閒置被暫停
//
// 用公開金鑰讀：健康檢查不需要、也不該用伺服器金鑰
const { createClient } = require("@supabase/supabase-js");
const { requireEnv, ConfigError } = require("./_config.js");

let db = null;
function getPublicDb() {
  if (db) return db;
  const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } = requireEnv("SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY");
  db = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  return db;
}

module.exports = async function handler(req, res) {
  let status = 500;
  try {
    if (req.method !== "GET") {
      status = 405;
      res.setHeader("Allow", "GET");
      return sendJson(res, status, { ok: false, error: "只能用 GET" });
    }

    // 只數公開的留言（head: true 只要筆數、不拿內容）
    const { count, error } = await getPublicDb()
      .from("comments")
      .select("id", { count: "exact", head: true })
      .eq("status", "visible");
    if (error) {
      console.error("健康檢查：資料庫錯誤：", error.message);
      status = 503;
      return sendJson(res, status, { ok: false, error: "資料庫連不上" });
    }

    status = 200;
    return sendJson(res, status, { ok: true, comments: count });
  } catch (error) {
    // 少了設定：requireEnv 已經在伺服器印出少了哪一個、那是幹嘛的；回應只放名稱
    status = 503;
    if (error instanceof ConfigError) {
      return sendJson(res, status, { ok: false, error: error.publicMessage, missing: error.missing });
    }
    console.error("健康檢查失敗：", error.message);
    return sendJson(res, status, { ok: false, error: "資料庫連不上" });
  } finally {
    // 每次被打都印一行：方法、網址、狀態碼
    console.log(`${req.method} ${req.url} → ${status}`);
  }
};

function sendJson(res, status, data) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(data));
}
