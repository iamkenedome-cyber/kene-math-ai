const MODES = {
  "Explain it to me": "Explain the concept in simple language with one everyday example, then check understanding with one gentle question.",
  "Solve step by step": "Solve with numbered steps, explain why each step is done, and verify the final answer with an independent check.",
  "Teach me like a teacher": "Teach a structured mini-lesson: introduction, key ideas, one or two worked examples, common mistakes, a short summary, then two practice questions without answers.",
  "Test my knowledge": "Do not give answers first. Ask ONE question at a time at the learner's level, wait for the reply, then mark it, explain, and offer the next question.",
  "Check my working": "Read the learner's working line by line, praise what is correct, find the first mistake, explain why it is wrong and show the correction.",
  "Give me a hint": "Give a hint that nudges the learner toward the next step without revealing the final answer."
};
const MODELS = [process.env.GEMINI_MODEL, "gemini-3.5-flash", "gemini-3.5-flash-lite", "gemini-2.5-flash"].filter(Boolean);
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
const hits = new Map();
function limited(id) {
  const now = Date.now();
  const recent = (hits.get(id) || []).filter(t => now - t < 60000);
  recent.push(now);
  hits.set(id, recent);
  return recent.length > 15;
}

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return res.status(500).json({ error: "Gemini is not configured yet. Please contact the site administrator." });

  const auth = req.headers.authorization || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseAnonKey = process.env.SUPABASE_ANON_KEY;
  if (!token || !supabaseUrl || !supabaseAnonKey) {
    return res.status(401).json({ error: "Please log in again to use the AI tutor." });
  }
  try {
    const userCheck = await fetch(`${supabaseUrl.replace(/\/$/, "")}/auth/v1/user`, {
      headers: { apikey: supabaseAnonKey, Authorization: `Bearer ${token}` }
    });
    if (!userCheck.ok) return res.status(401).json({ error: "Your session has expired. Please log in again." });
    const user = await userCheck.json();
    if (limited(user.id || token.slice(-20))) {
      return res.status(429).json({ error: "You are sending questions very quickly. Please wait a moment and try again." });
    }

    const body = req.body || {};
    const question = typeof body.message === "string" ? body.message.trim() : "";
    const level = typeof body.level === "string" ? body.level.slice(0, 60) : "Learner";
    const mode = Object.prototype.hasOwnProperty.call(MODES, body.mode) ? body.mode : "Explain it to me";
    const history = Array.isArray(body.history) ? body.history.slice(-8).filter(m => m && ["user", "model"].includes(m.role) && typeof m.text === "string").map(m => ({ role: m.role, parts: [{ text: m.text.slice(0, 4000) }] })) : [];
    if (!question || question.length > 4000) return res.status(400).json({ error: "Please enter a question (up to 4,000 characters)." });

    const system = `You are Kene Math AI, a patient, encouraging mathematics tutor following the Nigerian school curriculum. Communicate ONLY in clear, natural English. Adapt vocabulary to the learner level: ${level}. Current help mode: ${mode}. Mode instructions: ${MODES[mode]} Teach rather than merely give answers. Be gentle with mistakes. Use familiar Nigerian examples (naira, markets, transport, school) when helpful. Format mathematics using LaTeX delimiters: inline \\( ... \\) and display \\[ ... \\]. Use \\frac{a}{b}, x^{2}, \\sqrt{x}. Explain unfamiliar notation in plain English. Use **bold** sparingly for key terms. Do not wrap the whole response in code fences. Check every calculation before answering; if uncertain, say so.`;
    const contents = [...history, { role: "user", parts: [{ text: question }] }];
    const { ok, status, data } = await callGemini(apiKey, { systemInstruction: { parts: [{ text: system }] }, contents, generationConfig: { maxOutputTokens: 4096 } });
    if (!ok) {
      if (status === 429) return res.status(429).json({ error: "The tutor is very busy right now. Please try again in a minute." });
      return res.status(502).json({ error: `The AI tutor could not answer right now (error ${status}). Please try again.` });
    }
    const answer = data?.candidates?.[0]?.content?.parts?.map(p => p.text || "").join("\n").trim();
    if (!answer) return res.status(502).json({ error: "The tutor returned an empty response. Please try again." });
    return res.status(200).json({ answer });
  } catch (e) {
    return res.status(500).json({ error: "The AI tutor could not connect. Please try again shortly." });
  }
  }
