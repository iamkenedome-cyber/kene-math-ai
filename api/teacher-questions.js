const CLASSES = ["Primary 1","Primary 2","Primary 3","Primary 4","Primary 5","Primary 6","JSS 1","JSS 2","JSS 3","SS 1","SS 2","SS 3"];
const LEVELS = ["Easy", "Medium", "Hard"];
const KINDS = ["objective", "theory"];
const MODELS = [process.env.GEMINI_MODEL, "gemini-3.8-flash", "gemini-3.6-flash", "gemini-3.5-flash-lite"].filter(Boolean);

async function callGemini(apiKey, payload) {
  let last = { ok: false, status: 502, data: {} };
  for (const model of MODELS) {
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify(payload)
      });
      const data = await r.json().catch(() => ({}));
      if (r.ok) return { ok: true, status: 200, data };
      console.error("Gemini error", model, r.status, data?.error?.message);
      last = { ok: false, status: r.status, data };
    } catch (e) {
      console.error("Gemini fetch failed", model, e.message);
    }
  }
  return last;
}

// Daily allowance per learner, stored in Supabase (counts survive restarts and cannot be bypassed from the browser)
async function useDailyAllowance(supabaseUrl, anonKey, token, feature, limit) {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(new Date());
  try {
    const r = await fetch(`${supabaseUrl.replace(/\/$/, "")}/rest/v1/rpc/consume_daily_usage`, {
      method: "POST",
      headers: { apikey: anonKey, Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ p_day: day, p_feature: feature, p_limit: limit })
    });
    if (!r.ok) { console.error("Usage check failed", r.status); return "error"; }
    return (await r.json()) === true ? "ok" : "limit";
  } catch (e) {
    console.error("Usage check error", e.message);
    return "error";
  }
}
const hits = new Map();
function limited(id) {
  const now = Date.now();
  const recent = (hits.get(id) || []).filter(t => now - t < 60000);
  recent.push(now);
  hits.set(id, recent);
  return recent.length > 12;
}

const OBJECTIVE_SCHEMA = { type: "ARRAY", items: { type: "OBJECT",
  properties: {
    question: { type: "STRING" },
    options: { type: "ARRAY", items: { type: "STRING" } },
    correct: { type: "INTEGER" },
    answer: { type: "STRING" },
    marks: { type: "INTEGER" }
  },
  required: ["question", "options", "correct", "answer", "marks"] } };

const THEORY_SCHEMA = { type: "ARRAY", items: { type: "OBJECT",
  properties: {
    stem: { type: "STRING" },
    parts: { type: "ARRAY", items: { type: "OBJECT",
      properties: { text: { type: "STRING" }, marks: { type: "INTEGER" }, answer: { type: "STRING" } },
      required: ["text", "marks", "answer"] } }
  },
  required: ["stem", "parts"] } };

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  const apiKey = process.env.GEMINI_API_KEY;
  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseAnonKey = process.env.SUPABASE_ANON_KEY;
  const auth = req.headers.authorization || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!apiKey) return res.status(500).json({ error: "Question generation is not configured yet. Please contact the site administrator." });
  if (!token || !supabaseUrl || !supabaseAnonKey) return res.status(401).json({ error: "Please log in again." });
  try {
    const userCheck = await fetch(`${supabaseUrl.replace(/\/$/, "")}/auth/v1/user`, {
      headers: { apikey: supabaseAnonKey, Authorization: `Bearer ${token}` }
    });
    if (!userCheck.ok) return res.status(401).json({ error: "Your session has expired. Please log in again." });
    const user = await userCheck.json();
    if (limited(user.id || token.slice(-20))) return res.status(429).json({ error: "Please wait a minute before generating more questions." });
    const usage = await useDailyAllowance(supabaseUrl, supabaseAnonKey, token, "teacher", 30);
    if (usage === "error") return res.status(503).json({ error: "Usage check is not available right now. Please try again shortly." });
    if (usage === "limit") return res.status(429).json({ error: "You have reached today's limit for this feature. Please come back tomorrow." });

    const b = req.body || {};
    const kind = KINDS.includes(b.kind) ? b.kind : null;
    const cls = CLASSES.includes(b.cls) ? b.cls : null;
    const topic = typeof b.topic === "string" ? b.topic.trim().slice(0, 100) : "";
    const subject = typeof b.subject === "string" && b.subject.trim() ? b.subject.trim().slice(0, 60) : "Mathematics";
    const difficulty = LEVELS.includes(b.difficulty) ? b.difficulty : "Medium";
    const count = Math.min(10, Math.max(1, parseInt(b.count, 10) || 10));
    const avoid = Array.isArray(b.avoid) ? b.avoid.filter(x => typeof x === "string").slice(0, 50).map(x => x.slice(0, 200)) : [];
    if (!kind || !cls || !topic) return res.status(400).json({ error: "Please choose a question type, class and topic." });

    const avoidText = avoid.length ? " Do not write any of these again, or questions testing the same idea: " + JSON.stringify(avoid) + "." : "";
    const common = `for a Nigerian ${cls} learner on the topic "${topic}". Difficulty: ${difficulty}. Use vocabulary suited to ${cls} and Nigerian contexts (naira, markets, transport, school) where natural. Write mathematics with LaTeX delimiters \\( ... \\). Work every answer out carefully and check it before writing.${avoidText}`;
    let prompt, schema;
    if (kind === "objective") {
      prompt = `Write ${count} multiple-choice ${subject} questions ${common} Each question has exactly 4 distinct options and exactly one correct option. "correct" is the 0-based index of the correct option. "answer" is the worked solution in 1-4 sentences. "marks" is 1, 2 or 3.`;
      schema = OBJECTIVE_SCHEMA;
    } else {
      prompt = `Write ${count} theory ${subject} questions ${common} Each question has a short "stem" (may be an empty string) and 2 or 3 "parts", in order (they will be labelled a, b and c). Each part has "text" (the question for that part), "marks" (1 to 5) and "answer" (a model answer showing the key working, 1-5 sentences).`;
      schema = THEORY_SCHEMA;
    }

    const { ok, status, data } = await callGemini(apiKey, {
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { maxOutputTokens: 8192, responseMimeType: "application/json", responseSchema: schema }
    });
    if (!ok) return res.status(status === 429 ? 429 : 502).json({ error: `Could not generate questions right now (error ${status}). Please try again shortly.` });

    let raw = [];
    try { raw = JSON.parse(data?.candidates?.[0]?.content?.parts?.map(p => p.text || "").join("") || "[]"); } catch (_) {}
    if (!Array.isArray(raw)) raw = [];
    const clean = s => (typeof s === "string" ? s.trim() : "");
    const marksOf = (m, max) => Math.min(max, Math.max(1, parseInt(m, 10) || 1));

    let items;
    if (kind === "objective") {
      items = raw.filter(q => q && clean(q.question) && Array.isArray(q.options) && q.options.length === 4 &&
        q.options.every(o => clean(o)) && new Set(q.options.map(clean)).size === 4 &&
        Number.isInteger(q.correct) && q.correct >= 0 && q.correct <= 3)
        .map(q => ({ question: clean(q.question), options: q.options.map(clean), correct: q.correct, answer: clean(q.answer), marks: marksOf(q.marks, 3) }));
    } else {
      items = raw.filter(q => q && Array.isArray(q.parts) && q.parts.length >= 2 && q.parts.length <= 3 &&
        q.parts.every(p => p && clean(p.text) && clean(p.answer)))
        .map(q => ({ stem: clean(q.stem), parts: q.parts.map(p => ({ text: clean(p.text), marks: marksOf(p.marks, 5), answer: clean(p.answer) })) }));
    }
    items = items.slice(0, count);
    if (!items.length) return res.status(502).json({ error: "The questions came back incomplete. Please try again." });
    return res.status(200).json({ items });
  } catch (e) {
    return res.status(500).json({ error: "Could not connect. Please try again shortly." });
  }
                                      }
                                                                 
