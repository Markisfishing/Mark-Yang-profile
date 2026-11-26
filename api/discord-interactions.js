// Discord Slash Commands：管理留言板
// Discord 會把 Interaction POST 到這支 Vercel Function；真正的資料庫金鑰只在伺服器端使用。
const crypto = require("crypto");
const { createClient } = require("@supabase/supabase-js");

const DISCORD_PING = 1;
const DISCORD_APPLICATION_COMMAND = 2;
const DISCORD_RESPONSE = 4;
const DISCORD_EPHEMERAL = 64;
const SUB_COMMAND = 1;
const MAX_BODY_BYTES = 64 * 1024;

let supabase = null;

function getDb() {
  if (supabase) return supabase;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw appError(503, "Supabase 尚未設定完成");
  supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return supabase;
}

function appError(statusCode, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function userError(message) {
  return appError(400, message);
}

function dbError(error) {
  console.error("Discord 管理指令的 Supabase 錯誤：", error.message);
  return appError(502, "資料庫暫時連不上，請稍後再試");
}

function readList(name) {
  return String(process.env[name] || "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
}

function publicKeyFromHex(hex) {
  if (!/^[0-9a-f]{64}$/i.test(hex)) throw appError(503, "Discord Public Key 尚未設定完成");
  // Ed25519 SubjectPublicKeyInfo：DER header + 32-byte raw public key。
  const der = Buffer.concat([
    Buffer.from("302a300506032b6570032100", "hex"),
    Buffer.from(hex, "hex")
  ]);
  return crypto.createPublicKey({ key: der, format: "der", type: "spki" });
}

function verifyDiscordRequest(req, rawBody) {
  const signature = String(req.headers["x-signature-ed25519"] || "");
  const timestamp = String(req.headers["x-signature-timestamp"] || "");
  const publicKey = publicKeyFromHex(process.env.DISCORD_PUBLIC_KEY || "");
  if (!/^[0-9a-f]{128}$/i.test(signature) || !timestamp) return false;

  return crypto.verify(
    null,
    Buffer.from(timestamp + rawBody),
    publicKey,
    Buffer.from(signature, "hex")
  );
}

function readRawBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    let tooLarge = false;

    req.on("data", (chunk) => {
      if (tooLarge) return;
      raw += chunk;
      if (Buffer.byteLength(raw, "utf8") > MAX_BODY_BYTES) {
        tooLarge = true;
        reject(appError(413, "Discord 請求太大了"));
      }
    });
    req.on("end", () => {
      if (!tooLarge) resolve(raw);
    });
    req.on("error", reject);
  });
}

function interactionResponse(content) {
  return {
    type: DISCORD_RESPONSE,
    data: {
      content: String(content).slice(0, 1900),
      flags: DISCORD_EPHEMERAL,
      allowed_mentions: { parse: [] }
    }
  };
}

function getOption(options, name) {
  return options?.find((option) => option.name === name)?.value;
}

function getCommand(interaction) {
  if (interaction.type !== DISCORD_APPLICATION_COMMAND || interaction.data?.name !== "comment") {
    throw userError("不支援這個 Discord 指令");
  }
  const subcommand = interaction.data.options?.[0];
  if (!subcommand || subcommand.type !== SUB_COMMAND) throw userError("請選擇留言管理動作");
  return { name: subcommand.name, options: subcommand.options || [] };
}

function assertModerator(interaction) {
  const guildId = process.env.DISCORD_GUILD_ID;
  const userIds = readList("DISCORD_MODERATOR_USER_IDS");
  const roleIds = readList("DISCORD_MODERATOR_ROLE_IDS");
  if (!guildId || (!userIds.length && !roleIds.length)) {
    throw appError(503, "Discord 管理權限尚未設定完成");
  }
  if (interaction.guild_id !== guildId) throw appError(403, "這個指令不在允許的 Discord Server 使用");

  const userId = interaction.member?.user?.id || interaction.user?.id;
  const memberRoles = interaction.member?.roles || [];
  const allowed = userIds.includes(userId) || memberRoles.some((roleId) => roleIds.includes(roleId));
  if (!allowed) throw appError(403, "你沒有執行留言管理指令的權限");
  return { userId, userTag: interaction.member?.user?.global_name || interaction.member?.user?.username || "unknown" };
}

function validateCommentId(value) {
  const id = String(value || "").trim();
  if (!/^\d+$/.test(id)) throw userError("留言 id 必須是數字");
  return id;
}

function validateIpHash(value) {
  const hash = String(value || "").trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(hash)) throw userError("ip_hash 格式不正確");
  return hash;
}

function validateReason(value) {
  const reason = String(value || "").trim();
  if (reason.length > 200) throw userError("封鎖原因最多 200 個字");
  return reason || null;
}

async function getComment(id, columns = "id, name, body, status, created_at, hidden_at, ip_hash") {
  const result = await getDb().from("comments").select(columns).eq("id", id).maybeSingle();
  if (result.error) throw dbError(result.error);
  if (!result.data) throw userError(`找不到留言 #${id}`);
  return result.data;
}

async function writeAudit({ action, commentId, ipHash, reason, operator }) {
  const { error } = await getDb().from("moderation_audit_logs").insert({
    action,
    comment_id: commentId || null,
    ip_hash: ipHash || null,
    reason: reason || null,
    operator_id: operator.userId,
    operator_tag: operator.userTag
  });
  if (error) console.error("留言管理操作紀錄寫入失敗：", error.message);
}

async function hideOrRestore(id, status, operator) {
  const comment = await getComment(id, "id, status");
  if (comment.status === status) return `留言 #${id} 已經是 ${status === "hidden" ? "下架" : "公開"} 狀態`;

  const { data, error } = await getDb().from("comments")
    .update({ status })
    .eq("id", id)
    .select("id, status, hidden_at")
    .single();
  if (error) throw dbError(error);
  await writeAudit({ action: status === "hidden" ? "hide" : "restore", commentId: data.id, operator });
  return status === "hidden"
    ? `已下架留言 #${data.id}（${data.hidden_at || "時間未回傳"}）`
    : `已恢復留言 #${data.id} 公開顯示`;
}

async function blockComment(id, reason, operator) {
  const comment = await getComment(id, "id, ip_hash");
  if (!comment.ip_hash) throw userError(`留言 #${id} 沒有可用的 ip_hash，無法封鎖來源`);

  const { error } = await getDb().from("blocked_sources").upsert(
    { ip_hash: comment.ip_hash, reason },
    { onConflict: "ip_hash" }
  );
  if (error) throw dbError(error);
  await writeAudit({ action: "block", commentId: comment.id, ipHash: comment.ip_hash, reason, operator });
  return `已封鎖留言 #${id} 的來源${reason ? `（原因：${reason}）` : ""}`;
}

async function unblockSource(ipHash, operator) {
  const { data, error } = await getDb().from("blocked_sources")
    .delete()
    .eq("ip_hash", ipHash)
    .select("ip_hash");
  if (error) throw dbError(error);
  if (!data.length) return "找不到這個被封鎖的來源";
  await writeAudit({ action: "unblock", ipHash, operator });
  return "已解除這個來源的封鎖";
}

async function describeComment(id) {
  const comment = await getComment(id);
  const body = String(comment.body).replace(/```/g, "''' ");
  return [
    `留言 #${comment.id}`,
    `狀態：${comment.status === "hidden" ? "下架" : "公開"}`,
    `暱稱：${comment.name}`,
    `時間：${comment.created_at}`,
    "內容：",
    `> ${body.slice(0, 500)}`,
    comment.hidden_at ? `下架時間：${comment.hidden_at}` : ""
  ].filter(Boolean).join("\n");
}

async function listRecentComments() {
  const { data, error } = await getDb().from("comments")
    .select("id, name, body, status, created_at")
    .order("created_at", { ascending: false })
    .limit(10);
  if (error) throw dbError(error);
  if (!data.length) return "目前沒有留言";

  const lines = data.map((comment) => {
    const status = comment.status === "hidden" ? "下架" : "公開";
    const body = String(comment.body).replace(/[\r\n]+/g, " ").slice(0, 80);
    return `#${comment.id}｜${status}｜${comment.name}｜${body}`;
  });
  return ["最近 10 則留言：", ...lines].join("\n");
}

async function executeCommand(command, operator) {
  const id = getOption(command.options, "id");
  switch (command.name) {
    case "recent":
      return listRecentComments();
    case "hide":
      return hideOrRestore(validateCommentId(id), "hidden", operator);
    case "restore":
      return hideOrRestore(validateCommentId(id), "visible", operator);
    case "block":
      return blockComment(validateCommentId(id), validateReason(getOption(command.options, "reason")), operator);
    case "unblock":
      return unblockSource(validateIpHash(getOption(command.options, "ip_hash")), operator);
    case "info":
      return describeComment(validateCommentId(id));
    default:
      throw userError("不支援這個留言管理動作");
  }
}

async function processInteraction(interaction) {
  if (interaction.type === DISCORD_PING) return { type: DISCORD_PING };

  const operator = assertModerator(interaction);
  const command = getCommand(interaction);
  const content = await executeCommand(command, operator);
  return interactionResponse(content);
}

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.statusCode = 405;
    res.setHeader("Allow", "POST");
    return res.end("Method Not Allowed");
  }

  let verified = false;
  try {
    const rawBody = await readRawBody(req);
    if (!verifyDiscordRequest(req, rawBody)) {
      res.statusCode = 401;
      return res.end("Invalid request signature");
    }
    verified = true;

    let interaction;
    try {
      interaction = JSON.parse(rawBody);
    } catch {
      throw userError("Discord 請求不是合法的 JSON");
    }

    const response = await processInteraction(interaction);
    res.statusCode = 200;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    return res.end(JSON.stringify(response));
  } catch (error) {
    const status = error.statusCode || 500;
    if (!error.statusCode) console.error("Discord 管理指令失敗：", error);
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    if (verified) {
      res.statusCode = 200;
      const message = status >= 500 ? "Discord 管理指令暫時無法使用" : error.message;
      return res.end(JSON.stringify(interactionResponse(message)));
    }
    res.statusCode = status;
    if (status >= 400 && status < 500 && status !== 401) {
      return res.end(JSON.stringify(interactionResponse(error.message)));
    }
    return res.end(status === 401 ? "Invalid request signature" : JSON.stringify({ error: "Discord 管理指令暫時無法使用" }));
  }
};

// Vercel 必須保留 Discord 傳來的原始 body，才能驗證簽章。
module.exports.config = { api: { bodyParser: false } };
