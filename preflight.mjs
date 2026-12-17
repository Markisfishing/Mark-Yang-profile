// 上線前檢核：node preflight.mjs
//
// 把「上線前要注意的事」寫成機器問得出來、答案只有是或否的問題，每次推送都照跑一遍。
// 有任何一項不過就 exit(1)，GitHub Actions 那一排檢查會變紅叉。
// 只用 Node 內建的模組，不裝套件；本機跟 GitHub 的機器跑的是同一支。
//
// 這支程式不讀 .env／.env.local 的內容：只問 git「它有沒有被追蹤、有沒有被擋掉」。
import { execFileSync } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const results = [];

// 記下一項檢查的結果：通過印 ✓，沒過印 ✗ 和要怎麼處理
function check(title, problems) {
  results.push(problems.length === 0);
  console.log(`${problems.length ? "✗" : "✓"} ${title}`);
  for (const problem of problems) console.log(`    ${problem}`);
}

function git(...args) {
  return execFileSync("git", args, { encoding: "utf8" });
}

// 會進 git 的檔案：已經追蹤的，加上還沒追蹤、但沒被 .gitignore 擋掉的（下一次 commit 就會進去）
// dist/ 這種建置出來的被 .gitignore 擋掉了，本來就不在這份清單裡
const files = git("ls-files", "-z", "--cached", "--others", "--exclude-standard")
  .split("\0").filter(Boolean).filter((file) => existsSync(file));

// ── 1. 每個 JavaScript 檔語法正確 ─────────────────────────
// node --check 只檢查語法、不執行程式：少一個括號、改到一半忘了存，在這裡就擋下來
// （它不會發現 import 錯檔名、少環境變數 —— 那些要靠 smoke-test.mjs 真的啟動）
{
  const problems = [];
  for (const file of files.filter((f) => /\.(js|mjs|cjs)$/.test(f))) {
    try {
      execFileSync(process.execPath, ["--check", file], { stdio: "pipe" });
    } catch (error) {
      const firstLine = String(error.stderr || "").split("\n").find((line) => /Error/.test(line)) || "語法錯誤";
      problems.push(`${file}：${firstLine.trim()}`);
    }
  }
  check("每個 .js／.mjs 檔語法正確（node --check）", problems);
}

// ── 2. .gitignore 有擋掉 .env ────────────────────────────
// 問 git 本人：.env、.env.local 會不會被忽略（比自己讀 .gitignore 的字可靠，萬用字元也算得到）
{
  const problems = [];
  for (const name of [".env", ".env.local"]) {
    try {
      git("check-ignore", "-q", name);
    } catch {
      problems.push(`${name} 沒有被 .gitignore 擋掉：在 .gitignore 加一行 ${name}`);
    }
  }
  check(".gitignore 有擋掉 .env、.env.local", problems);
}

// ── 3. .env 沒有被 git 追蹤 ──────────────────────────────
// 早就 commit 過的 .env，事後寫進 .gitignore 也擋不到：要用 git ls-files 問「它在不在版控裡」
{
  const tracked = git("ls-files").split("\n")
    .filter((file) => /(^|\/)\.env($|\.)/.test(file) && !file.endsWith(".env.example"));
  check(".env 沒有被 git 追蹤（git ls-files 印不出 .env）", tracked.map((file) =>
    `${file} 在版控裡：git rm --cached ${file}，而且裡面的金鑰要當成已經外洩，去後台換新的`));
}

// ── 4. 程式碼裡沒有看起來像金鑰的字串 ─────────────────────
// 抓三種：sb_secret_、sb_publishable_ 開頭的 Supabase 金鑰，以及 eyJ 開頭的 JWT（舊版 Supabase 金鑰長這樣）
// 兩種處理方式差很多，所以分開說；看不出是哪一把的，照「要作廢」那一種說
// 抓到的時候只印檔名和第幾行，不印那一串
{
  const problems = [];
  const KEY = /sb_secret_[A-Za-z0-9_-]{10,}|sb_publishable_[A-Za-z0-9_-]{10,}|eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g;
  const TEXT = /\.(js|mjs|cjs|vue|ts|html|css|md|json|sql|txt|yml|yaml|toml|env|example|svg)$|(^|\/)\.[a-z]+rc$|(^|\/)\.gitignore$/i;
  for (const file of files.filter((f) => TEXT.test(f))) {
    readFileSync(file, "utf8").split("\n").forEach((line, index) => {
      for (const match of line.match(KEY) || []) {
        const where = `${file} 第 ${index + 1} 行`;
        if (isPublicKey(match)) {
          problems.push(`${where}：公開金鑰（publishable／anon）寫在檔案裡 —— 移出檔案、改用環境變數就好，不用作廢`);
        } else {
          problems.push(`${where}：伺服器金鑰（secret／service_role）或看不出是哪一把 —— 移出檔案，而且要立刻去 Supabase 後台作廢、換一把新的`);
        }
      }
    });
  }
  check("程式碼裡沒有寫死的金鑰（sb_secret_、sb_publishable_、eyJ 開頭的長字串）", problems);
}

// sb_publishable_ 開頭、或 JWT 中間那段解開來 role 是 anon 的，算公開金鑰；其他都當成要作廢的那一種
function isPublicKey(token) {
  if (token.startsWith("sb_publishable_")) return true;
  if (!token.startsWith("eyJ")) return false;
  try {
    const payload = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
    return payload.role === "anon";
  } catch {
    return false;
  }
}

// ── 5. 設定需要的變數 .env.example 裡都有 ──────────────────
// 變數清單的來源是 api/_config.js；新加了變數卻忘了寫進 .env.example，下一個人就不知道要設它
const exampleText = existsSync(".env.example") ? readFileSync(".env.example", "utf8") : null;
const exampleLines = (exampleText || "").split(/\r?\n/).filter((line) => /^\s*[A-Za-z_][A-Za-z0-9_]*\s*=/.test(line));
{
  const problems = [];
  if (exampleText === null) {
    problems.push(".env.example 不存在：照 api/_config.js 的清單建一份，只放名稱跟說明");
  } else {
    const listed = new Set(exampleLines.map((line) => line.split("=")[0].trim()));
    const { ENV } = require("./api/_config.js");
    for (const name of Object.keys(ENV)) {
      if (!listed.has(name)) problems.push(`.env.example 少了 ${name}（api/_config.js 有登記它）`);
    }
  }
  check("api/_config.js 登記的變數 .env.example 裡都有", problems);
}

// ── 6. .env.example 裡沒有填真的值 ─────────────────────────
// .env.example 會進 git：等號後面有東西，就等於把那個值推上 GitHub（只印名稱，不印值）
{
  const filled = exampleLines
    .filter((line) => line.slice(line.indexOf("=") + 1).trim() !== "")
    .map((line) => `${line.split("=")[0].trim()} 有填值：.env.example 只留名稱跟說明，等號後面清空`);
  check(".env.example 裡沒有填真的值", filled);
}

// ── 結果 ─────────────────────────────────────────────
const failed = results.filter((ok) => !ok).length;
if (failed) {
  console.log(`\n${failed} 項沒過，不能上線。`);
  process.exit(1);
}
console.log(`\n${results.length} 項全部通過，可以上線。`);
