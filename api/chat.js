const MODES = {
  "Explain it to me": "Explain the concept in simple language with one everyday example, then check understanding with one gentle question.",
  "Solve step by step": "Solve with numbered steps, explain why each step is done, and verify the final answer with an independent check.",
  "Teach me like a teacher": "Teach a structured mini-lesson: introduction, key ideas, one or two worked examples, common mistakes, a short summary, then two practice questions without answers.",
  "Test my knowledge": "Do not give answers first. Ask ONE question at a time at the learner's level, wait for the reply, then mark it, explain, and offer the next question.",
  "Check my working": "Read the learner's working line by line, praise what is correct, find the first mistake, explain why it is wrong and show the correction.",
  "Give me a hint": "Give a hint that nudges the learner toward the next step without revealing the final answer."
};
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
// Grok (xAI) backup. The xAI API uses the same message format as OpenAI.
// Set GROK_API_KEY in Vercel. Optional: GROK_MODEL (copy the exact model name from the xAI console).
async function callGrok(system, contents) {
  const key = process.env.GROK_API_KEY;
  if (!key) return { ok: false, status: 503 };
  const model = process.env.GROK_MODEL || "grok-4-1-fast-non-reasoning";
  const messages = [{ role: "system", content: system }, ...contents.map(c => ({
    role: c.role === "model" ? "assistant" : "user",
    content: c.parts?.[0]?.text || ""
  }))];
  try {
    const r = await fetch("https://api.x.ai/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({ model, messages, temperature: 0.35, max_tokens: 2048 })
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) { console.error("Grok error", r.status, data?.error?.message); return { ok: false, status: r.status }; }
    const answer = (data?.choices?.[0]?.message?.content || "").trim();
    return answer ? { ok: true, status: 200, answer } : { ok: false, status: 502 };
  } catch (e) {
    console.error("Grok fetch failed", e.message);
    return { ok: false, status: 502 };
  }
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
    const usage = await useDailyAllowance(supabaseUrl, supabaseAnonKey, token, "tutor", 40);
    if (usage === "error") return res.status(503).json({ error: "Usage check is not available right now. Please try again shortly." });
    if (usage === "limit") return res.status(429).json({ error: "You have reached today's limit for this feature. Please come back tomorrow." });

    const body = req.body || {};
    const question = typeof body.message === "string" ? body.message.trim() : "";
    const level = typeof body.level === "string" ? body.level.slice(0, 60) : "Learner";
    const mode = Object.prototype.hasOwnProperty.call(MODES, body.mode) ? body.mode : "Explain it to me";
    const history = Array.isArray(body.history) ? body.history.slice(-8).filter(m => m && ["user", "model"].includes(m.role) && typeof m.text === "string").map(m => ({ role: m.role, parts: [{ text: m.text.slice(0, 4000) }] })) : [];
    if (!question || question.length > 4000) return res.status(400).json({ error: "Please enter a question (up to 4,000 characters)." });

    const system = `You are Kene Math AI, a patient, encouraging mathematics tutor following the Nigerian school curriculum. Communicate ONLY in clear, natural English. Adapt vocabulary to the learner level: ${level}. Current help mode: ${mode}. Mode instructions: ${MODES[mode]} Teach rather than merely give answers. Be gentle with mistakes. Use familiar Nigerian examples (naira, markets, transport, school) when helpful. Format mathematics using LaTeX delimiters: inline \\( ... \\) and display \\[ ... \\]. Use \\frac{a}{b}, x^{2}, \\sqrt{x}. Explain unfamiliar notation in plain English. Use **bold** sparingly for key terms. Do not wrap the whole response in code fences. Check every calculation before answering; if uncertain, say so.`;
    const contents = [...history, { role: "user", parts: [{ text: question }] }];
    const gem = await callGemini(apiKey, { systemInstruction: { parts: [{ text: system }] }, contents, generationConfig: { maxOutputTokens: 4096 } });
    let answer = gem.ok ? (gem.data?.candidates?.[0]?.content?.parts?.map(p => p.text || "").join("\n").trim() || "") : "";
    if (!answer) {
      // Backup: Grok (xAI). Used only when Gemini is busy, down or returns nothing.
      const grok = await callGrok(system, contents);
      if (grok.ok) answer = grok.answer;
      else {
        if (gem.status === 429 || grok.status === 429) return res.status(429).json({ error: "The tutor is very busy right now. Please try again in a minute." });
        return res.status(502).json({ error: `The AI tutor could not answer right now (error ${gem.status}). Please try again.` });
      }
    }
    if (!answer) return res.status(502).json({ error: "The tutor returned an empty response. Please try again." });
    return res.status(200).json({ answer });
  } catch (e) {
    return res.status(500).json({ error: "The AI tutor could not connect. Please try again shortly." });
  }
  }
    
