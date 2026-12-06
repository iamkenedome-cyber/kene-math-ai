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

    const body = req.body || {};
    const question = typeof body.message === "string" ? body.message.trim() : "";
    const level = typeof body.level === "string" ? body.level.slice(0, 60) : "Learner";
    const mode = typeof body.mode === "string" ? body.mode.slice(0, 60) : "Explain it simply";
    const history = Array.isArray(body.history) ? body.history.slice(-8).filter(m => m && ["user", "model"].includes(m.role) && typeof m.text === "string").map(m => ({ role: m.role, parts: [{ text: m.text.slice(0, 4000) }] })) : [];
    if (!question || question.length > 4000) return res.status(400).json({ error: "Please enter a question (up to 4,000 characters)." });

    const system = `You are Kene Math AI, a patient, encouraging mathematics tutor for learners. Communicate ONLY in clear, natural English. Adapt vocabulary to the learner level: ${level}. Requested help mode: ${mode}. Teach rather than merely give answers. Explain steps and why they work; be gentle with mistakes. Use everyday examples when helpful. Format mathematics using LaTeX delimiters: inline \( ... \) and display \[ ... \]. Use \frac{a}{b} for fractions, x^{2} for powers, \sqrt{x} for roots, and readable equations. After unfamiliar notation, explain it in plain English. Do not wrap the entire response in code fences. Be mathematically careful; if uncertain, say so.`;
    const contents = [...history, { role: "user", parts: [{ text: question }] }];
    const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=" + encodeURIComponent(apiKey), {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents, generationConfig: { temperature: 0.35, maxOutputTokens: 1800 } })
    });
    const data = await response.json();
    if (!response.ok) {
      const message = data?.error?.message || "Gemini could not answer right now.";
      return res.status(response.status === 429 ? 429 : 502).json({ error: message });
    }
    const answer = data?.candidates?.[0]?.content?.parts?.map(p => p.text || "").join("\n").trim();
    if (!answer) return res.status(502).json({ error: "Gemini returned an empty response. Please try again." });
    return res.status(200).json({ answer });
  } catch (e) {
    return res.status(500).json({ error: "The AI tutor could not connect. Please try again shortly." });
  }
      }
