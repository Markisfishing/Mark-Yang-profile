// 頻率限制與來源辨識（檔名開頭的 _ 讓 Vercel 不把它當成一條網址）
//
// ipHashOf(req)                      送出者來源的 HMAC 雜湊；只存雜湊，資料庫外洩也拿不到原始 IP
// checkRateLimits(rules, onError)    依規則各記一次，任何一條超過就回 { retryAfter }，都沒超過回 null
//
// 計數存在 Supabase 的 rate_limits 表（supabase/migrations/20261217010000_rate_limits.sql），
// 用只在後端的伺服器金鑰呼叫 hit_rate_limit()；Vercel 開幾個實例都算同一份
const crypto = require("crypto");
const { createClient } = require("@supabase/supabase-js");
const { optionalEnv } = require("./_config.js");

// 送出者的來源：Vercel 會把真正的 IP 放在 x-forwarded-for 第一個；本機開發沒有就用連線位址
function ipHashOf(req) {
  const forwarded = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  const ip = forwarded || req.headers["x-real-ip"] || req.socket?.remoteAddress || "unknown";
  const secret = optionalEnv("IP_HASH_SECRET") || optionalEnv("SUPABASE_SECRET_KEY");
  return crypto.createHmac("sha256", secret).update(ip).digest("hex");
}

let db = null;
function getDb() {
  if (db) return db;
  // 頻率限制是加分的保護：沒設定時不擋，也不讓整條 API 停下來
  const url = optionalEnv("SUPABASE_URL");
  const key = optionalEnv("SUPABASE_SECRET_KEY");
  if (!url || !key) return null;
  db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return db;
}

// rules: [{ key, windowSeconds, max }]
// 資料庫沒設定或連不上時不擋（回 null），只記 log：頻率限制壞掉不該連帶讓功能不能用
async function checkRateLimits(rules) {
  const client = getDb();
  if (!client) return null;
  try {
    const hits = await Promise.all(rules.map(({ key, windowSeconds }) =>
      client.rpc("hit_rate_limit", { p_key: key, p_window_seconds: windowSeconds })));
    let retryAfter = 0;
    rules.forEach(({ windowSeconds, max }, index) => {
      const { data, error } = hits[index];
      if (error) throw error;
      if (data > max) {
        // 固定時間窗：等到這個窗結束就重新計算
        const elapsed = Math.floor(Date.now() / 1000) % windowSeconds;
        retryAfter = Math.max(retryAfter, windowSeconds - elapsed);
      }
    });
    return retryAfter ? { retryAfter } : null;
  } catch (error) {
    console.error("頻率限制檢查失敗，這次不擋：", error.message);
    return null;
  }
}

module.exports = { ipHashOf, checkRateLimits };
