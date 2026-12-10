// 留言板的登入（前端這一半）：email＋密碼註冊、登入、登出、拿目前的 token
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

// 註冊：一樣交給 Supabase（密碼雜湊、確認信都由它處理）
// 回傳 { result, error }：
//   result "signedIn"   不用確認信，註冊完直接登入
//   result "checkEmail" 要先到信箱點確認信；連結會帶回留言板
//   error              代碼：weakPassword、rateLimited、unavailable、notConfigured
// 已經註冊過的 email 也回 checkEmail（Supabase 不說這個 email 有沒有人用，避免被拿來查名單）
export async function signUp(email, password) {
  if (!supabase) return { error: "notConfigured" };
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: `${window.location.origin}/guestbook` }
  });
  if (error) {
    if (error.code === "weak_password" || /password/i.test(error.message)) return { error: "weakPassword" };
    if (error.status === 429 || /rate limit/i.test(error.code || "")) return { error: "rateLimited" };
    if (error.code === "user_already_exists") return { result: "checkEmail" };
    return { error: "unavailable" };
  }
  return { result: data.session ? "signedIn" : "checkEmail" };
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
