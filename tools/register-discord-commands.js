// 將留言管理 Slash Commands 註冊到指定 Discord Server。
// 使用前請在本機 .env.local 設定 DISCORD_APPLICATION_ID、DISCORD_GUILD_ID、DISCORD_BOT_TOKEN。
const fs = require("fs");
const path = require("path");

loadEnvFile(path.join(__dirname, "..", ".env.local"));

const applicationId = process.env.DISCORD_APPLICATION_ID;
const guildId = process.env.DISCORD_GUILD_ID;
const botToken = process.env.DISCORD_BOT_TOKEN;
if (!applicationId || !guildId || !botToken) {
  throw new Error("缺少 DISCORD_APPLICATION_ID、DISCORD_GUILD_ID 或 DISCORD_BOT_TOKEN");
}

const commands = [{
  name: "comment",
  description: "管理留言板留言",
  options: [
    subcommand("recent", "查看最近 10 則留言"),
    subcommand("hide", "下架一則留言", [commentIdOption()]),
    subcommand("restore", "恢復一則留言公開顯示", [commentIdOption()]),
    subcommand("block", "封鎖留言來源", [
      commentIdOption(),
      { type: 3, name: "reason", description: "封鎖原因（可省略）", required: false, max_length: 200 }
    ]),
    subcommand("unblock", "解除來源封鎖", [{
      type: 3,
      name: "ip_hash",
      description: "通知中的 64 位元 ip_hash",
      required: true,
      min_length: 64,
      max_length: 64
    }]),
    subcommand("info", "查看一則留言", [commentIdOption()])
  ]
}];

const url = `https://discord.com/api/v10/applications/${applicationId}/guilds/${guildId}/commands`;
fetch(url, {
  method: "PUT",
  headers: {
    Authorization: `Bot ${botToken}`,
    "Content-Type": "application/json"
  },
  body: JSON.stringify(commands)
})
  .then(async (response) => {
    const text = await response.text();
    if (!response.ok) throw new Error(`Discord 註冊指令失敗（HTTP ${response.status}）：${text}`);
    console.log(`已註冊 ${JSON.parse(text).length} 個 Discord 指令。`);
  })
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });

function subcommand(name, description, options) {
  return { type: 1, name, description, options };
}

function commentIdOption() {
  return {
    type: 3,
    name: "id",
    description: "留言 id",
    required: true,
    min_length: 1,
    max_length: 20
  };
}

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  for (const line of fs.readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const separator = trimmed.indexOf("=");
    if (separator === -1) continue;
    const key = trimmed.slice(0, separator).trim();
    const rawValue = trimmed.slice(separator + 1).trim();
    if (!process.env[key]) process.env[key] = rawValue.replace(/^["']|["']$/g, "");
  }
}
