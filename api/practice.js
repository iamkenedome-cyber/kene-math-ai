const CLASSES = ["Primary 1","Primary 2","Primary 3","Primary 4","Primary 5","Primary 6","JSS 1","JSS 2","JSS 3","SS 1","SS 2","SS 3"];
const LEVELS = ["Easy", "Medium", "Hard"];
const MODELS = [process.env.GEMINI_MODEL, "gemini-3.5-flash", "gemini-3.5-flash-lite", "gemini-2.5-flash"].filter(Boolean);
async function callGemini(apiKey, payload, level) {
  let last = { ok: false, status: 502, data: {} };
  for (const model of MODELS) {
    try {
      const send = body => fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify(body)
      });
      let r = level && model.startsWith("gemini-3")
        ? await send({ ...payload, generationConfig: { ...payload.generationConfig, thinkingConfig: { thinkingLevel: level } } })
        : await send(payload);
      if (r.status === 400 && level && model.startsWith("gemini-3")) r = await send(payload);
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
const hits = new Map();
function limited(id) {
  const now = Date.now();
  const recent = (hits.get(id) || []).filter(t => now - t < 60000);
  recent.push(now);
  hits.set(id, recent);
  return recent.length > 14;
}

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  const apiKey = process.env.GEMINI_API_KEY;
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
    const count = Math.min(10, Math.max(3, parseInt(b.count, 10) || 10));
    const avoid = Array.isArray(b.avoid) ? b.avoid.filter(x => typeof x === "string").slice(0, 50).map(x => x.slice(0, 200)) : [];
    if (!cls || !topic) return res.status(400).json({ error: "Please choose a class and a topic." });

    const prompt = `Write ${count} multiple-choice mathematics questions for a Nigerian ${cls} learner on the topic "${topic}". Difficulty: ${difficulty}. Use vocabulary suited to ${cls}. Use Nigerian contexts (naira, markets, transport, school) where natural. Each question has exactly 4 distinct options and exactly one correct option; "answer" is its 0-based index. Work out every answer carefully and double-check it before writing. "explanation" is 1-2 sentences showing the working. Write mathematics with LaTeX delimiters \\( ... \\). Do not repeat questions.${avoid.length ? " Do not write any of these questions again, or ones testing the same idea: " + JSON.stringify(avoid) : ""}`;
    const { ok, status, data } = await callGemini(apiKey, {
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: {
        maxOutputTokens: 8192, responseMimeType: "application/json",
        responseSchema: { type: "ARRAY", items: { type: "OBJECT",
          properties: { question: { type: "STRING" }, options: { type: "ARRAY", items: { type: "STRING" } }, answer: { type: "INTEGER" }, explanation: { type: "STRING" } },
          required: ["question", "options", "answer", "explanation"] } }
      }
    });
    if (!ok) {
      return res.status(status === 429 ? 429 : 502).json({ error: `Could not prepare questions right now (error ${status}). Please try again shortly.` });
    }
    let items = [];
    try { items = JSON.parse(data?.candidates?.[0]?.content?.parts?.map(p => p.text || "").join("") || "[]"); } catch (_) {}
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
