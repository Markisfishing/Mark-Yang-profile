// 驗證：「這個請求是誰送的」只在這個檔案裡問（檔名開頭的 _ 讓 Vercel 不把它當成一條網址）
//
// 登入、密碼、token 簽發與過期全部交給 Supabase Auth，這裡一行都不自己做；
// 這裡只拿請求帶來的 token 去問 Supabase「這是誰」。換一家驗證服務，只要改這個檔案。
//
// 其他地方只認得 whoIs() 的回傳值：
//   null               沒登入，或 token 是壞的、過期的（呼叫的人決定要不要回 401）
//   { id, db }         id 是登入者的 id；db 是「帶著這個人身分」的資料庫連線，
//                      用它寫資料時，資料庫的 RLS 政策會照這個人檢查（只能改、刪自己的）
const { createClient } = require("@supabase/supabase-js");
const { requireEnv } = require("./_config.js");

// token 只從 Authorization: Bearer <token> 拿，不看其他位置
function tokenOf(req) {
  const match = /^Bearer\s+(\S+)$/i.exec(String(req.headers.authorization || "").trim());
  return match ? match[1] : null;
}

async function whoIs(req) {
  const token = tokenOf(req);
  if (!token) return null;

  // 用公開金鑰（publishable key）連線，再把使用者的 token 放在 Authorization：
  // 資料庫看到的是「這個登入的人」，不是可以跳過所有政策的伺服器金鑰
  // 少了設定就停下來，並在伺服器印出少了哪一個（見 api/_config.js）
  const { SUPABASE_URL: url, SUPABASE_PUBLISHABLE_KEY: key } = requireEnv("SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY");

  // 每個請求各建一個連線、不存登入狀態，兩個請求不會共用同一個人的身分
  const db = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${token}` } }
  });

  // 問 Supabase：這個 token 是誰的（會連到 Supabase 驗證，不是只解開 token 自己看）
  const { data, error } = await db.auth.getUser(token);
  if (data?.user) return { id: data.user.id, db };
  // token 壞掉、過期、被登出：當成沒登入（401），不是伺服器錯誤（500）
  // Supabase 本身連不上（沒有狀態碼或 5xx）才是伺服器這邊的問題
  if (error && (!error.status || error.status >= 500)) {
    console.error("Supabase Auth 錯誤：", error.message);
    throw authError(502, "登入服務暫時連不上，請稍後再試");
  }
  return null;
}

function authError(statusCode, publicMessage) {
  const error = new Error(publicMessage);
  error.statusCode = statusCode;
  error.publicMessage = publicMessage;
  return error;
}

module.exports = { whoIs };
