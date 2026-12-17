// 環境變數集中在這裡（檔名開頭的 _ 讓 Vercel 不把它當成一條網址）
//
// 每一個都寫清楚：哪幾條 API 要用、必要還是選填、它是幹嘛的。
// 值只放在本機的 .env.local 與 Vercel 的 Settings → Environment Variables，不進 git；
// 名稱與說明另外列在 .env.example（同一份清單，改這裡也要改那裡，preflight.mjs 會對）。
//
// 用法：const { SUPABASE_URL } = requireEnv("SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY");
//   少了任何一個就丟出 ConfigError：伺服器的終端機（Vercel 的 Logs）印「少了哪一個、那是幹嘛的」，
//   回給瀏覽器的只有名稱，不會有值，也不會是 undefined。
//   空字串也算少了。

// 「也接受」：Supabase 新舊兩種金鑰名稱都認（新專案叫 publishable／secret，舊的叫 anon／service_role）
const ENV = {
  // ── Supabase（留言板、/api/health、登入、頻率限制）─────────────
  SUPABASE_URL: {
    required: true,
    purpose: "Supabase 專案網址，後端連資料庫用（Supabase 後台 Connect 的 Project URL）"
  },
  SUPABASE_PUBLISHABLE_KEY: {
    required: true,
    aliases: ["SUPABASE_ANON_KEY"],
    purpose: "Supabase 公開金鑰（sb_publishable_ 開頭），讀公開留言、/api/health、確認登入者是誰"
  },
  SUPABASE_SECRET_KEY: {
    required: true,
    aliases: ["SUPABASE_SERVICE_ROLE_KEY"],
    purpose: "Supabase 伺服器金鑰（sb_secret_ 開頭，只放後端），留言的新增、修改、防洗版與封鎖名單"
  },
  IP_HASH_SECRET: {
    required: false,
    purpose: "把訪客 IP 雜湊成防洗版用的代號；沒設就用 SUPABASE_SECRET_KEY 代替"
  },
  DISCORD_WEBHOOK_URL: {
    required: false,
    purpose: "有新留言時通知 Discord 頻道；沒設就不通知"
  },

  // ── AI 聊天（/api/chat）──────────────────────────────
  AI_PROVIDER: {
    required: false,
    purpose: "用哪一家模型：groq（預設）或 openai"
  },
  GROQ_API_KEY: {
    required: false,
    purpose: "Groq 的 API 金鑰；AI_PROVIDER 是 groq（預設）時 /api/chat 一定要有"
  },
  GROQ_MODEL: {
    required: false,
    purpose: "Groq 的模型名稱；沒設用 openai/gpt-oss-120b"
  },
  OPENAI_API_KEY: {
    required: false,
    purpose: "OpenAI 的 API 金鑰；AI_PROVIDER 是 openai 時 /api/chat 一定要有"
  },
  AI_MODEL: {
    required: false,
    purpose: "OpenAI 的模型名稱；AI_PROVIDER 是 openai 時要設"
  },

  // ── NASA 每日一圖（/api/apod）───────────────────────
  NASA_API_KEY: {
    required: false,
    purpose: "NASA API 金鑰；沒設用公開的 DEMO_KEY（次數比較少）"
  },

  // ── Discord 管理指令（/api/discord-interactions）──────────
  DISCORD_PUBLIC_KEY: {
    required: false,
    purpose: "Discord Application 的 Public Key，驗證指令真的來自 Discord；要用 Discord 管理留言時必填"
  },
  DISCORD_GUILD_ID: {
    required: false,
    purpose: "允許管理指令的 Discord Server ID；要用 Discord 管理留言時必填"
  },
  DISCORD_MODERATOR_USER_IDS: {
    required: false,
    purpose: "可以管理留言的 Discord 使用者 ID（逗號分隔），和下一個至少設一個"
  },
  DISCORD_MODERATOR_ROLE_IDS: {
    required: false,
    purpose: "可以管理留言的 Discord 身分組 ID（逗號分隔），和上一個至少設一個"
  },
  DISCORD_APPLICATION_ID: {
    required: false,
    purpose: "只在本機註冊 Slash Commands（npm run discord:register）時用，不放 Vercel"
  },
  DISCORD_BOT_TOKEN: {
    required: false,
    purpose: "只在本機註冊 Slash Commands 時用，不放 Vercel、不進前端"
  },

  // ── 前端建置時用（打包進網頁，本來就公開）────────────────
  // VITE_ 開頭的是 Vite 建置時讀的，後端用不到，所以不列成「少了就停」的那一種
  VITE_SUPABASE_URL: {
    required: false,
    frontend: true,
    purpose: "前端登入用的 Supabase 網址（建置時打包進網頁）"
  },
  VITE_SUPABASE_KEY: {
    required: false,
    frontend: true,
    purpose: "前端登入用的公開金鑰（sb_publishable_ 開頭，建置時打包進網頁）"
  }
};

class ConfigError extends Error {
  constructor(missing) {
    super(`少了必要的環境變數：${missing.join("、")}`);
    this.missing = missing;
    this.statusCode = 503;
    // 回給瀏覽器的只有名稱：讓人知道去設哪一個，但不洩漏任何值
    this.publicMessage = `伺服器少了設定：${missing.join("、")}`;
  }
}

// 讀一個變數：先看正式名稱，再看「也接受」的舊名稱；空白當成沒設
function readEnv(name) {
  for (const key of [name, ...(ENV[name]?.aliases || [])]) {
    const value = String(process.env[key] ?? "").trim();
    if (value) return value;
  }
  return "";
}

// 這一條 API 要用的變數，一次要齊；少了就印出少了哪一個、那是幹嘛的，然後停下來
function requireEnv(...names) {
  const values = {};
  const missing = [];
  for (const name of names) {
    const value = readEnv(name);
    if (value) values[name] = value;
    else missing.push(name);
  }
  if (missing.length) {
    for (const name of missing) {
      const aliases = ENV[name]?.aliases?.length ? `（也接受 ${ENV[name].aliases.join("、")}）` : "";
      console.error(`[設定] 少了 ${name}${aliases}：${ENV[name]?.purpose || "（沒有登記在 api/_config.js）"}`);
    }
    throw new ConfigError(missing);
  }
  return values;
}

// 選填的變數：沒設回空字串，呼叫的人決定要不要用預設值
function optionalEnv(name) {
  return readEnv(name);
}

module.exports = { ENV, requireEnv, optionalEnv, ConfigError };
