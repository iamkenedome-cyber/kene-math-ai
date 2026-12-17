const CLASSES = ["Primary 1","Primary 2","Primary 3","Primary 4","Primary 5","Primary 6","JSS 1","JSS 2","JSS 3","SS 1","SS 2","SS 3"];
const LEVELS = ["Easy", "Medium", "Hard"];
const DEFAULT_MODEL = "gpt-6.2-sol";

async function callOpenAI(apiKey, payload) {
  const model = process.env.OPENAI_MODEL || DEFAULT_MODEL;
  try {
    const r = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ model, ...payload })
    });
    const data = await r.json().catch(() => ({}));
    if (r.ok) return { ok: true, status: 200, data };
    console.error("OpenAI error", model, r.status, data?.error?.message);
    return { ok: false, status: r.status, data };
  } catch (e) {
    console.error("OpenAI fetch failed", model, e.message);
    return { ok: false, status: 502, data: {} };
  }
}

const QUESTION_SCHEMA = {
  type: "object",
  properties: {
    questions: {
      type: "array",
      items: {
        type: "object",
        properties: {
          question: { type: "string" },
          options: { type: "array", items: { type: "string" } },
          answer: { type: "integer" },
          explanation: { type: "string" }
        },
        required: ["question", "options", "answer", "explanation"],
        additionalProperties: false
      }
    }
  },
  required: ["questions"],
  additionalProperties: false
};

const hits = new Map();
function limited(id) {
  const now = Date.now();
  const recent = (hits.get(id) || []).filter(t => now - t < 60000);
  recent.push(now);
  hits.set(id, recent);
  return recent.length > 6;
}

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  const apiKey = process.env.OPENAI_API_KEY;
  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseAnonKey = process.env.SUPABASE_ANON_KEY;
  const auth = req.headers.authorization || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!apiKey) return res.status(500).json({ error: "Practice is not configured yet. Please contact the site administrator." });
  if (!token || !supabaseUrl || !supabaseAnonKey) return res.status(401).json({ error: "Please log in again." });
  try {
    const userCheck = await fetch(`${supabaseUrl.replace(/\/$/, "")}/auth/v1/user`, {
      headers: { apikey: supabaseAnonKey, Authorization: `Bearer ${token}` }
    });
    if (!userCheck.ok) return res.status(401).json({ error: "Your session has expired. Please log in again." });
    const user = await userCheck.json();
    if (limited(user.id || token.slice(-20))) return res.status(429).json({ error: "Please wait a minute before starting another practice set." });

    const b = req.body || {};
    const cls = CLASSES.includes(b.cls) ? b.cls : null;
    const topic = typeof b.topic === "string" ? b.topic.trim().slice(0, 100) : "";
    const difficulty = LEVELS.includes(b.difficulty) ? b.difficulty : "Medium";
    const count = Math.min(50, Math.max(10, parseInt(b.count, 10) || 10));
    if (!cls || !topic) return res.status(400).json({ error: "Please choose a class and a topic." });

    const prompt = `Write ${count} multiple-choice mathematics questions for a Nigerian ${cls} learner on the topic "${topic}". Difficulty: ${difficulty}. Use vocabulary suited to ${cls}. Use Nigerian contexts (naira, markets, transport, school) where natural. Each question has exactly 4 distinct options and exactly one correct option; "answer" is its 0-based index (0 to 3). Work out every answer carefully and double-check it before writing. "explanation" is 1-2 sentences showing the working. Write mathematics with LaTeX delimiters \\( ... \\). Do not repeat questions. Return only the JSON object.`;
    const { ok, status, data } = await callOpenAI(apiKey, {
      messages: [{ role: "user", content: prompt }],
      max_completion_tokens: 8192,
      response_format: { type: "json_schema", json_schema: { name: "practice_questions", strict: true, schema: QUESTION_SCHEMA } }
    });
    if (!ok) {
      return res.status(status === 429 ? 429 : 502).json({ error: `Could not prepare questions right now (error ${status}). Please try again shortly.` });
    }
    let items = [];
    try { items = JSON.parse(data?.choices?.[0]?.message?.content || "{}").questions || []; } catch (_) {}
    const questions = (Array.isArray(items) ? items : []).filter(q =>
      q && typeof q.question === "string" && typeof q.explanation === "string" &&
      Array.isArray(q.options) && q.options.length === 4 && q.options.every(o => typeof o === "string" && o.trim()) &&
      new Set(q.options.map(o => o.trim())).size === 4 && Number.isInteger(q.answer) && q.answer >= 0 && q.answer <= 3
    ).slice(0, count);
    if (questions.length < 3) return res.status(502).json({ error: "The questions came back incomplete. Please try again." });
    return res.status(200).json({ questions });
  } catch (e) {
    return res.status(500).json({ error: "Could not connect. Please try again shortly." });
  }
}
