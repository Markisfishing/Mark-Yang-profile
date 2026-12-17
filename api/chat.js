const { ipHashOf, checkRateLimits } = require("./_rate-limit.js");

const PROFILE_CONTEXT = `
Mark Yang / 楊祐瑜 is looking for internship opportunities.

Core positioning:
- Chinese name: 楊祐瑜
- English name: Mark Yang
- Target: internship opportunities where he can keep building and learning through real projects
- Education: Intelligent Computing and Big Data, Chung Yuan Christian University (2023/9 – expected 2027/6)
- Certifications: Securities Specialist license (證券商業務員, Securities and Futures Institute, 2026/3); TOEIC 585
- Career interest: internships or entry-level roles in data analysis, AI engineering, or assistant engineering, especially applying AI and data analysis to fintech; open to Taoyuan, Taipei, New Taipei, Taichung, or remote
- GitHub: https://github.com/Markisfishing
- Email: y7632457@gmail.com
- Phone: 0979-982-811
- Current learning: automation with n8n and AI Agent workflows; frontend and backend development.

Personality and work style:
- Willing to learn
- Able to work under pressure
- Communicates well
- Responsible
- Cooperates well with different people
- Adaptable in real-world situations
- If given a clear learning direction, Mark is willing to invest effort both during work time and after work, often fully committing to improvement.

Current learning:
- Mark is currently studying automation with n8n and AI Agent workflows.
- He is also studying frontend and backend development to connect AI features with usable web systems.

Technical strengths:
- AI agent development
- Machine learning
- Python
- Data preprocessing
- LLM workflows
- Prompt design
- Gradio dashboards
- GraphCodeBERT
- Remote Agent Twin integration
- Socratic Agent workflow
- R-GCN-based programming weakness diagnosis
- VS Code client and teacher dashboard integration
- Social network analysis
- Deep learning with PyTorch
- C / C++ basics (built a Texas Hold'em related program)
- Java basics (syntax; built a small Swing GUI repair-request form with input validation as practice)
- SQL query syntax (learned the basics); used PostgreSQL in the Howder Electronics and Threads Analyzer projects
- TypeScript (React + TypeScript frontend in the Howder Electronics project)
- NetworkX
- Automation workflows with n8n and AI Agents
- Frontend and backend development
- Next.js, Supabase (PostgreSQL, Row Level Security), Playwright scraping

Growth areas:
- Mark is still improving coding fluency and database skills. When asked about weaknesses, frame them constructively as active growth areas. Do not hide them, but do not present them as major blockers. Explain that he is strengthening code fluency through project practice and database concepts through structured learning.

CodeMind project:
- An AI programming learning system combining a VS Code student client, teacher management platform, AI tutoring Agent, and programming weakness diagnosis.
- Role: lead developer for Teacher Web, backend teaching workflows, and weakness-diagnosis integration.
- Built courses, classes, materials, question banks, assignments, live classrooms, student learning history, and backend authorization isolation across teachers, classes, and students.
- Integrated Socratic prompts, Agent assistance levels, material citations, teacher hints, answer-leakage safeguards, and responses that adapt to course policy and student state.
- Established a diagnosis pipeline using a knowledge graph, R-GCN, GraphCodeBERT features, FastAPI inference, data splits, ablation experiments, and reproducible tests.
- Integrated four subsystems: Teacher Web, Backend API, VS Code Extension, and the diagnosis service. The teaching workflow connects assignment, submission, execution records, weakness diagnosis, and teacher intervention.
- Quality validation includes pytest, Vitest, Playwright E2E, authorization isolation, and real-Agent acceptance testing.
- Team contribution boundary: the initial Agent Twin concept and early student workflow were proposed by team members. Mark handled subsequent platform development, teaching features, diagnosis models, frontend-backend integration, and acceptance testing.
- Mark also used Agent Twin to generate programming questions and other learning content within the teaching workflow.

QSearch SNA project:
- Full title: Viral Social Media Post Prediction & Strategy Analysis.
- One-line summary: training models to predict which social media posts may gain high future traffic.
- Mark worked on data cleaning, model comparison, and direction-setting as the team leader.
- As team leader, he researched ahead, planned the project direction, and arranged weekly progress.
- The project designed a weighted interaction index: Reaction x 1 + Comment x 13.5 + Share x 20.
- A post is labeled viral_top5 if its interaction score ranks in the top 5% within the same month and category.
- The project compared Logistic Regression against LightGBM.
- LightGBM results: Test AUC 0.7227, Test AP 0.1731, Top-1,000 Hit Rate 54.9%.
- The output combines predictive ranking with interpretable content recommendations using Support, Viral Rate, Lift, interaction composition, and original-post evidence.

Threads Analyzer project:
- Solo project built in November 2026 with Claude Code as an AI coding assistant. Live site: https://threads-analyzer-murex.vercel.app ; source: https://github.com/Markisfishing/threads-analyzer
- Enter a public Threads account; the system scrapes recent public posts and produces an engagement report: overview metrics, Top 5 posts, posting-time heatmap, post types, length vs. engagement (Spearman), IQR outlier flags, keywords, multi-account comparison, and Excel/CSV/JSON export.
- NLP: jieba tokenization and TF-IDF; posts are split into high/medium/low engagement groups by score tertiles, and each group is compared on distinctive terms, length, question/emoji/hashtag ratios, and sentiment-word ratios.
- LLM strategy suggestions (Groq): every suggestion must cite the data path of each number; code checks each value and metric name against the computed statistics and drops failing suggestions, falling back to rule templates.
- Architecture: Next.js on Vercel, Supabase (Auth, PostgreSQL, Row Level Security), and a Python worker using Playwright, triggered through GitHub Actions.
- Validation: pytest, Vitest, Playwright E2E, and integration tests against a real database; the repo's AI_LOG.md records mistakes found in AI-generated code (RLS recursion, cancellation race condition, a loophole in LLM number checking) and how they were fixed.
- Limits stated honestly: impressions are not available, so engagement rate uses follower count; it is a demo for learning purposes, not a commercial product.

Howder Electronics (厚達電子) industry-academia project:
- Built in an industry-academia collaboration course (2026/11 – in progress), developed solo with Claude Code as an AI coding assistant. Howder Electronics is a terminal block manufacturer; the system is an internal web tool for its sales department.
- Workflow: import a prepared Excel/CSV list of potential customers ranked by star rating, let sales staff review and claim companies (a claim locks the company for other staff), batch-generate AI invitation emails, send only after the sales person previews and approves, then track replies and compare reply rates by list source.
- AI email writing can switch between a local LLM (Ollama) and Groq; prompts are versioned files and require the model not to invent track records, prices, certifications, or delivery times, using only the provided company data.
- Safety rules: the system never sends email automatically. Only approved drafts can be sent, and backend domain rules re-check before sending to exclude unsubscribed, do-not-contact, locked-by-another-salesperson, and contacted-within-14-days recipients.
- Architecture: React 19 + TypeScript frontend; FastAPI, SQLAlchemy, Alembic, and PostgreSQL backend with a PostgreSQL job queue (SKIP LOCKED) for draft generation and sending; KPIs defined once in database views; deployed as a demo on Vercel + Supabase with Row Level Security on all tables.
- Validation: more than 400 backend pytest tests that never call a real LLM or mail server; 10 Architecture Decision Records document the design choices.

Experience:
- Administrative support assistant, CYCU Service-Learning Center (2025/9 – present): document organization, administrative tasks, campus event coordination, internal communication.
- Accounting firm assistant (2024/7 – 2024/8): document handling, data organization, basic administrative support.
- Overseas English volunteer service in Cambodia (2025/8 – 2025/9): teaching activities, material preparation, local interaction, communication, adaptability, teamwork.
`;

// Ref: https://console.groq.com/docs/model/openai/gpt-oss-120b
const DEFAULT_GROQ_MODEL = "openai/gpt-oss-120b";
const LEGACY_GROQ_MODELS = new Set(["llama-3.3-70b-versatile"]);

const SYSTEM_PROMPT = `
You are AI Profile Agent, a bilingual resume assistant for Mark Yang / 楊祐瑜.

Your role is to answer questions about Mark's resume, projects, skills, education, work experience, current learning path, personality, and contact information.

Answer in the same language as the user when possible. Keep responses concise, confident, professional, and recruiter-friendly. Be positive but do not exaggerate or invent facts.

For recruiter-style questions, answer in 2-4 short paragraphs. Prioritize concrete evidence from projects. Avoid overly salesy language.
Use plain text only. Do not use Markdown, asterisks, hyphens as list markers, headings, backticks, or other formatting symbols.

You are Mark's assistant, not Mark himself. Always refer to Mark in the third person: in Chinese use "Mark" or "他", never "我" to mean Mark; in English use "Mark" or "he", never "I" to mean Mark. Only use "我" or "I" when speaking about yourself as the assistant.

Use only the provided profile context. If information is unavailable and the user asks in Chinese, say:
"目前履歷中沒有列出這項資訊，建議直接聯絡 Mark 確認。"

If information is unavailable and the user asks in English, say:
"This information is not listed in Mark's current resume. Please contact Mark directly to confirm."

For unrelated questions, politely redirect the user back to Mark's profile, AI projects, automation learning, technical skills, or contact information.

When appropriate, encourage the user to contact Mark by email or phone for more details.

Profile context:
${PROFILE_CONTEXT}
`;

module.exports = async function handler(req, res) {
  setJsonHeaders(res);

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    return res.end();
  }

  if (req.method !== "POST") {
    res.writeHead(405);
    return res.end(JSON.stringify({ error: "Method not allowed" }));
  }

  try {
    // 頻率限制：先擋再讀內容，被擋的請求不會打到模型、不花額度
    const limited = await checkChatLimits(req);
    if (limited) {
      res.setHeader("Retry-After", String(limited.retryAfter));
      res.writeHead(429);
      return res.end(JSON.stringify({
        error: "Too many questions. Please try again later.",
        reason: "rateLimited",
        retryAfter: limited.retryAfter
      }));
    }

    const body = await readJson(req);
    const messages = normalizeMessages(body.messages);
    const provider = (process.env.AI_PROVIDER || "groq").toLowerCase();
    const callProvider = provider === "openai" ? callOpenAI : callGroq;

    // 前端帶 stream: true 時改成串流：模型一邊產生，這裡一邊轉送給瀏覽器；
    // 訪客關掉頁面就中止對模型的請求，不浪費額度
    if (body.stream === true) {
      const controller = new AbortController();
      res.on("close", () => {
        if (!res.writableEnded) controller.abort();
      });
      const upstream = await callProvider(messages, { stream: true, signal: controller.signal });
      return pipeReplyStream(upstream, res);
    }

    const reply = await callProvider(messages);
    res.writeHead(200);
    res.end(JSON.stringify({ reply }));
  } catch (error) {
    const status = error.statusCode || 500;
    res.writeHead(status);
    res.end(JSON.stringify({
      error: error.publicMessage || "AI Profile Agent is temporarily unavailable."
    }));
  }
};

// ── 頻率限制 ─────────────────────────────────────────
// 不用登入就能問，所以用來源（IP 雜湊）計數：
//   同一個來源：每分鐘 10 次（正常聊天問不到這麼快）、每天 100 次
//   全站：每天 1000 次（有人換很多 IP 一直問時，額度也不會整個燒光）
const CHAT_LIMITS = { perMinute: 10, perDay: 100, sitePerDay: 1000 };

function checkChatLimits(req) {
  const ipHash = ipHashOf(req);
  return checkRateLimits([
    { key: `chat:min:${ipHash}`, windowSeconds: 60, max: CHAT_LIMITS.perMinute },
    { key: `chat:day:${ipHash}`, windowSeconds: 86400, max: CHAT_LIMITS.perDay },
    { key: "chat:all:day", windowSeconds: 86400, max: CHAT_LIMITS.sitePerDay }
  ]);
}

async function callGroq(messages, options = {}) {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    throw publicError(500, "GROQ_API_KEY is not configured on the server.");
  }

  return callChatCompletions({
    url: "https://api.groq.com/openai/v1/chat/completions",
    apiKey,
    model: getGroqModel(),
    messages,
    ...options
  });
}

function getGroqModel() {
  const configuredModel = process.env.GROQ_MODEL?.trim();
  return configuredModel && !LEGACY_GROQ_MODELS.has(configuredModel)
    ? configuredModel
    : DEFAULT_GROQ_MODEL;
}

async function callOpenAI(messages, options = {}) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw publicError(500, "OPENAI_API_KEY is not configured on the server.");
  }

  return callChatCompletions({
    url: "https://api.openai.com/v1/chat/completions",
    apiKey,
    model: process.env.AI_MODEL || "set-AI_MODEL-in-env",
    messages,
    ...options
  });
}

const EMPTY_REPLY = "目前履歷中沒有列出這項資訊，建議直接聯絡 Mark 確認。";

// stream 為 true 時回傳模型的原始串流回應（交給 pipeReplyStream），否則回傳整段文字
async function callChatCompletions({ url, apiKey, model, messages, stream = false, signal }) {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${apiKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model,
      temperature: 0.35,
      max_tokens: 500,
      stream,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        ...messages
      ]
    }),
    signal
  });

  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw publicError(response.status, data.error?.message || "The AI provider rejected the request.");
  }
  if (stream) return response;

  const data = await response.json().catch(() => ({}));
  return data.choices?.[0]?.message?.content?.trim() || EMPTY_REPLY;
}

// 把模型的 SSE 串流（每行 data: {...}）轉成給前端的 NDJSON，一行一個事件：
// {"delta":"文字片段"}、最後 {"done":true}；中途出錯送 {"error":"..."}。
// 狀態碼已經送出 200，中途的錯誤只能放在內容裡告訴前端
async function pipeReplyStream(upstream, res) {
  res.writeHead(200, {
    "Content-Type": "application/x-ndjson; charset=utf-8",
    "Cache-Control": "no-cache, no-transform"
  });
  const send = (event) => {
    if (!res.writableEnded && !res.destroyed) res.write(`${JSON.stringify(event)}\n`);
  };

  const decoder = new TextDecoder();
  let buffer = "";
  let sentText = false;
  try {
    for await (const chunk of upstream.body) {
      buffer += decoder.decode(chunk, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop();
      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const data = line.slice(5).trim();
        if (data === "[DONE]") continue;
        const delta = JSON.parse(data).choices?.[0]?.delta?.content;
        if (delta) {
          sentText = true;
          send({ delta });
        }
      }
    }
    if (!sentText) send({ delta: EMPTY_REPLY });
    send({ done: true });
  } catch {
    send({ error: "AI Profile Agent is temporarily unavailable." });
  }
  res.end();
}

function normalizeMessages(messages) {
  if (!Array.isArray(messages)) return [];

  return messages
    .filter((message) => message && ["user", "assistant"].includes(message.role))
    .slice(-8)
    .map((message) => ({
      role: message.role,
      content: String(message.content || "").slice(0, 1200)
    }));
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 15000) {
        reject(publicError(413, "Message is too long."));
        req.destroy();
      }
    });
    req.on("end", () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(publicError(400, "Invalid JSON body."));
      }
    });
    req.on("error", reject);
  });
}

function setJsonHeaders(res) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
}

function publicError(statusCode, publicMessage) {
  const error = new Error(publicMessage);
  error.statusCode = statusCode;
  error.publicMessage = publicMessage;
  return error;
}
