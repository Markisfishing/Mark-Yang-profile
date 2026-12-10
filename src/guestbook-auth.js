// 留言板的登入（前端這一半）：email＋密碼登入、登出、拿目前的 token
//
// 密碼、token 簽發、過期與重新整理全部交給 Supabase Auth，這裡一行都不自己做。
// 網址跟公開金鑰（publishable key）從 .env.local 的 VITE_SUPABASE_URL、VITE_SUPABASE_KEY 來，
// 打包時 Vite 會把這兩個值放進網頁（本來就是公開的）；不寫死在程式碼裡，換金鑰不用改程式。
// 伺服器那一半（token → 這是誰）在 api/_auth.js。
import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_KEY;

// 沒設定的話登入功能關閉，但留言列表照樣看得到
export const authReady = Boolean(url && key);
const supabase = authReady ? createClient(url, key) : null;

// 目前登入的人：{ email } 或 null（email 只用來在畫面上顯示「已登入：…」）
export async function currentUser() {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session ? { email: data.session.user.email } : null;
}

// 呼叫 /api/comments 時放在 Authorization: Bearer 後面的那一串；沒登入回 null
export async function currentToken() {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

// 登入：成功回 null；失敗回原因代碼（帳密錯誤不分「帳號不存在」或「密碼錯」，Supabase 本來就不說）
export async function signIn(email, password) {
  if (!supabase) return "notConfigured";
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (!error) return null;
  if (error.code === "email_not_confirmed") return "notConfirmed";
  if (error.status === 400) return "invalid";
  return "unavailable";
}

export async function signOut() {
  if (supabase) await supabase.auth.signOut();
}

// 登入、登出、token 自動更新時通知畫面重畫（例如另一個分頁登出了）
export function onAuthChange(callback) {
  if (!supabase) return;
  supabase.auth.onAuthStateChange((event) => {
    if (event === "SIGNED_IN" || event === "SIGNED_OUT") callback(event);
  });
}
