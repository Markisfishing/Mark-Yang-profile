// 權限驗證：繞過畫面直接打 API 與 Supabase，列出預期 vs 實際
// 用法：node .claude/skills/權限驗證/verify.mjs
// 需要環境變數 TEST_A_EMAIL、TEST_A_PASSWORD、TEST_B_EMAIL、TEST_B_PASSWORD；Supabase 網址與公開金鑰從 .env.local 讀
import fs from "fs";

const envFile = fs.existsSync(".env.local") ? fs.readFileSync(".env.local", "utf8") : "";
const fileEnv = Object.fromEntries(envFile.split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l))
  .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).replace(/^"|"$/g, "")]));
const env = (k) => process.env[k] || fileEnv[k];

const BASE = env("BASE") || "https://mark-yang-profile.vercel.app";
const SB = env("VITE_SUPABASE_URL");
const PUB = env("VITE_SUPABASE_KEY");
for (const k of ["TEST_A_EMAIL", "TEST_A_PASSWORD", "TEST_B_EMAIL", "TEST_B_PASSWORD"]) {
  if (!env(k)) { console.error(`缺少環境變數 ${k}`); process.exit(2); }
}
if (!SB || !PUB) { console.error("缺少 VITE_SUPABASE_URL 或 VITE_SUPABASE_KEY"); process.exit(2); }

async function login(email, password) {
  const r = await fetch(`${SB}/auth/v1/token?grant_type=password`, {
    method: "POST", headers: { apikey: PUB, "Content-Type": "application/json" }, body: JSON.stringify({ email, password })
  });
  const j = await r.json();
  if (!j.access_token) { console.error(`${email} 登入失敗（${r.status}）`); process.exit(2); }
  return { token: j.access_token, id: j.user.id };
}

const api = async (method, path, token, body, raw) => {
  const r = await fetch(BASE + path, {
    method, headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: raw ?? (body ? JSON.stringify(body) : undefined)
  });
  const text = await r.text();
  let json; try { json = JSON.parse(text); } catch { json = text; }
  return { status: r.status, json, text };
};
const rest = async (method, table, query, token, body) => {
  const r = await fetch(`${SB}/rest/v1/${table}${query}`, {
    method, headers: { apikey: PUB, Authorization: `Bearer ${token}`, "Content-Type": "application/json", Prefer: "count=exact" },
    body: body ? JSON.stringify(body) : undefined
  });
  await r.text();
  return { status: r.status, range: r.headers.get("content-range") };
};

const results = [];
const check = (no, label, ok, actual, expected) => {
  results.push(ok);
  console.log(`#${no} ${label} → ${actual}（預期 ${expected}）${ok ? "✅" : "❌"}`);
};
const blocked = (r) => r.status === 401 || r.status === 403 || r.range === "*/0";

const A = await login(env("TEST_A_EMAIL"), env("TEST_A_PASSWORD"));
const B = await login(env("TEST_B_EMAIL"), env("TEST_B_PASSWORD"));
// 亂改的 JWT：格式對、簽章亂寫。執行時才組出來，檔案裡就不會有一串長得像金鑰的字（preflight.mjs 會抓）
const b64 = (obj) => Buffer.from(JSON.stringify(obj)).toString("base64url");
const FAKE = `${b64({ alg: "HS256" })}.${b64({ role: "authenticated" })}.tamperedsig`;
const marker = `權限驗證 ${Date.now()}`;

// 1
let r = await api("POST", "/api/comments", null, { name: "x", body: marker + " 沒登入" });
const leaked = (await api("GET", "/api/comments")).text.includes(marker + " 沒登入");
check(1, "沒登入 POST", r.status === 401 && !leaked, `${r.status}${leaked ? "，而且存進去了" : ""}`, "401 且沒存");
// 2
for (const m of ["POST", "PATCH", "DELETE"]) {
  r = await api(m, m === "POST" ? "/api/comments" : "/api/comments/1", FAKE, { body: "x" });
  check(2, `亂改 JWT ${m}`, r.status === 401, r.status, 401);
}
// 3、4
r = await api("POST", "/api/comments", A.token, { name: "測試甲", body: marker, author_id: B.id });
const id = r.json?.comment?.id;
check(3, "甲 POST 多送 author_id=乙", r.status === 201, r.status, 201);
const listA = (await api("GET", "/api/comments", A.token)).json.comments;
const listB = await api("GET", "/api/comments", B.token);
const mineA = listA.find((c) => c.id === id)?.mine, mineB = listB.json.comments.find((c) => c.id === id)?.mine;
check(3, "作者是甲", mineA === true && mineB === false, `甲 mine=${mineA}、乙 mine=${mineB}`, "true／false");
const leak = /author_id|email|ip_hash/.test(listB.text);
check(4, "回應不含 author_id／email／ip_hash", !leak, leak ? "有" : "沒有", "沒有");
// 5
r = await api("PATCH", `/api/comments/${id}`, B.token, { body: "乙改的" });
check(5, "乙 PATCH 甲的", r.status === 403, r.status, 403);
r = await api("DELETE", `/api/comments/${id}`, B.token);
check(5, "乙 DELETE 甲的", r.status === 403, r.status, 403);
// 6
const old = listA.find((c) => c.id !== id && !c.mine && !listB.json.comments.find((x) => x.id === c.id)?.mine);
if (old) {
  r = await api("PATCH", `/api/comments/${old.id}`, A.token, { body: "改舊的" });
  check(6, `甲 PATCH 舊留言 #${old.id}`, r.status === 403, r.status, 403);
  r = await api("DELETE", `/api/comments/${old.id}`, B.token);
  check(6, `乙 DELETE 舊留言 #${old.id}`, r.status === 403, r.status, 403);
}
// 7
r = await rest("PATCH", "comments", `?id=eq.${id}`, B.token, { body: "直連改" });
check(7, "乙直連 PATCH 甲的", blocked(r), `${r.status} ${r.range}`, "影響 0 筆或 401／403");
r = await rest("DELETE", "comments", `?id=eq.${id}`, B.token);
check(7, "乙直連 DELETE 甲的", blocked(r), `${r.status} ${r.range}`, "影響 0 筆或 401／403");
// 8
r = await rest("POST", "comments", "", B.token, { name: "乙", body: marker + " 直連", author_id: B.id, ip_hash: "fake" });
check(8, "乙直連 POST（自填 ip_hash）", r.status === 401 || r.status === 403, r.status, "401／403");
// 9、10
r = await rest("GET", "comments", "?select=id,author_id,ip_hash", PUB);
check(9, "公開金鑰讀 author_id／ip_hash", r.status === 401 || r.status === 403, r.status, "401／403");
r = await rest("GET", "blocked_sources", "?select=*", PUB);
check(10, "公開金鑰讀 blocked_sources", r.status === 401 || r.status === 403, r.status, "401／403");

// 收拾：刪掉自己建的測試留言
if (id) await api("DELETE", `/api/comments/${id}`, A.token);

const failed = results.filter((ok) => !ok).length;
console.log(failed ? `\n${failed} 項沒過` : "\n全部通過");
process.exit(failed ? 1 : 0);
