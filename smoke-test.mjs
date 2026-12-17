// 冒煙測試：node smoke-test.mjs
//
// 真的把 API 跑起來、打一次，看它會不會回應 —— 不是證明功能完整，是證明它沒有整台燒掉。
// 語法檢查（preflight.mjs）擋不到的在這裡擋：import 錯檔名、少一個環境變數、少裝一個套件。
//
// 它也要在 GitHub Actions 上跑，而那台機器沒有登入 Vercel，所以不用 vercel dev：
// 這裡用 Node 內建的 http 開一個小伺服器，把 api/health.js、api/comments.js 掛上去，打完就關掉。
// 只送 GET，不往資料庫寫、改、刪；只印狀態碼和少了哪一個變數，不印留言內容。
import http from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

// ── 1. 讀設定 ───────────────────────────────────────────
// 本機：有 .env、.env.local 就讀進來（不蓋掉已經設好的）；GitHub Actions：workflow 從 Secrets 帶進來
for (const file of [".env", ".env.local"]) {
  if (!existsSync(file)) continue;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
    if (match && !process.env[match[1]]) process.env[match[1]] = match[2].replace(/^["']|["']$/g, "");
  }
}

// 冒煙測試只打不用登入的 GET，用到的就這兩個；少了（空字串也算）就說出少了哪一個，不往下跑
const { ENV } = require("./api/_config.js");
const NEEDED = ["SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY"];
const missing = NEEDED.filter((name) =>
  ![name, ...(ENV[name]?.aliases || [])].some((key) => String(process.env[key] ?? "").trim()));
if (missing.length) {
  for (const name of missing) console.log(`✗ 少了 ${name}：${ENV[name].purpose}`);
  console.log("\n本機：檢查 .env.local；GitHub Actions：到 repo 的 Settings → Secrets and variables → Actions 設定");
  process.exit(1);
}

// ── 2. 載入 API ─────────────────────────────────────────
// require 失敗（import 錯檔名、少裝套件）就是「服務起不來」：印出第一個 error
let routes;
try {
  routes = {
    "/api/health": require("./api/health.js"),
    "/api/comments": require("./api/comments.js")
  };
} catch (error) {
  console.log("✗ 服務起不來 —— 第一個 error 是：\n");
  console.log(`  ${error.message.split("\n")[0]}`);
  process.exit(1);
}

// ── 3. 開一個小伺服器，把 handler 掛上去 ─────────────────────
// Vercel 平常會幫 handler 補 request.query、response.status()、response.json()，這裡自己補上
const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://localhost");
  req.query = Object.fromEntries(url.searchParams);
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (data) => {
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify(data));
    return res;
  };
  const handler = routes[url.pathname];
  if (!handler) {
    res.statusCode = 404;
    return res.end();
  }
  Promise.resolve(handler(req, res)).catch((error) => {
    // handler 自己沒接住的錯誤：回 500，冒煙測試就會失敗
    console.log(`  （${url.pathname} 丟出錯誤：${error.message.split("\n")[0]}）`);
    if (!res.headersSent) res.statusCode = 500;
    res.end();
  });
});

// ── 4. 打一次，看狀態碼 ───────────────────────────────────
// 埠號用 0：讓作業系統挑一個空的，不會跟本機開著的 dev server 撞到
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}`;

let failed = 0;
for (const path of Object.keys(routes)) {
  try {
    // 10 秒還沒回就算失敗（多半是 Supabase 暫停了或連不上）
    const response = await fetch(base + path, { signal: AbortSignal.timeout(10_000) });
    await response.arrayBuffer();  // 讀完回應，但不印內容
    const ok = response.status === 200;
    if (!ok) failed++;
    console.log(`${ok ? "✓" : "✗"} GET ${path} → ${response.status}${ok ? "" : "（應該是 200）"}`);
  } catch (error) {
    failed++;
    console.log(`✗ GET ${path} → 沒有回應（${error.name === "TimeoutError" ? "超過 10 秒" : error.message}）`);
  }
}

// ── 5. 關掉伺服器，回報結果 ───────────────────────────────
// 一定要關：沒關的話，在 GitHub 上會一直跑到逾時
await new Promise((resolve) => server.close(resolve));
if (failed) {
  console.log(`\n${failed} 條沒過，冒煙測試失敗。`);
  process.exit(1);
}
console.log("\n冒煙測試全部通過。");
// Supabase 的連線可能還留著，直接結束，不讓它卡住
process.exit(0);
