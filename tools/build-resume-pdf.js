// 把 resume/resume.html 轉成網站下載用的 public/assets/mark-yang-resume.pdf
// 用本機已安裝的 Edge 或 Chrome 無頭模式列印，不額外安裝套件
// 執行：npm run resume:pdf
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const root = path.resolve(__dirname, "..");
const source = path.join(root, "resume", "resume.html");
const output = path.join(root, "public", "assets", "mark-yang-resume.pdf");

const candidates = [
  process.env.CHROME_PATH,
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium"
].filter(Boolean);

const browser = candidates.find((file) => fs.existsSync(file));
if (!browser) {
  console.error("找不到 Edge 或 Chrome，請用環境變數 CHROME_PATH 指定瀏覽器路徑");
  process.exit(1);
}

execFileSync(browser, [
  "--headless",
  "--disable-gpu",
  "--no-pdf-header-footer",
  `--print-to-pdf=${output}`,
  pathToFileURL(source).href
], { stdio: "inherit" });

console.log(`已輸出 ${path.relative(root, output)}`);
