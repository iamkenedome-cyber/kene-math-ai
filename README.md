# Kene Math AI

A KeneTech mathematics learning platform, built as a mobile-first static website with a Vercel serverless Gemini endpoint and Supabase authentication.

## Important status note
This ZIP is a cleaned staged foundation and UI update, not a completed implementation of every item in `docs/MASTER-ROADMAP.md`. The existing Learning Centre, Practice Centre, Exam Preparation, Math Laboratory and Teacher Question Centre include planned/placeholder areas that still require development. The full verified NERDC topic database has not yet been populated.

## Included in this update
- Existing Supabase signup/login/session foundation and learner-record helpers.
- Existing `/api/chat` Gemini endpoint; it reads `GEMINI_API_KEY` from the Vercel server environment.
- Founder portrait used as the Kene AI tutor avatar.
- Fast animated “Kene AI is thinking” indicator while a real request is in progress.
- KeneTech signature motion system: animated mathematical orbits, floating formulas, subtle cyan brand glow, polished page/message entrances and a reduced-motion accessibility fallback. Animations are decorative and do not hold back AI response rendering.
- Founder biography headed “The Visionary Behind KeneTech — Kenedome”, followed by the KeneTech project list.
- Supplied Nigerian primary classroom image (`primary-classroom.png`).
- Light/dark theme state aligned with CSS theme selectors.
- Curriculum schema template and detailed staged roadmap.
- No nested ZIP archives.

## Vercel environment variables
Configure these in Vercel Project Settings → Environment Variables, for Production, Preview and Development as needed:
- `GEMINI_API_KEY` — Google AI Studio API key (secret; keep only in Vercel)
- `SUPABASE_URL` — Supabase project URL
- `SUPABASE_ANON_KEY` — Supabase publishable/anon key supported by the project setup

Redeploy after changing environment variables. Do not send API keys in chat, put them in this ZIP, or commit them to GitHub. The browser uses the public Supabase URL and publishable key in `supabase-config.js`; never use a Supabase service-role key in browser code.

`.env.example` contains placeholders only.

## Supabase requirements
The app expects `profiles` and `learning_records` tables with correctly configured Row Level Security. Verify existing tables and policies before running any SQL; do not blindly recreate tables or delete existing records. The API checks the learner's Supabase access token before calling Gemini.

## Deploy
Import the repository into Vercel with Framework Preset `Other`; the repository root must contain `index.html`, `styles.css`, `app.js`, `supabase-config.js` and `api/chat.js`.

## Next development phases
See `docs/MASTER-ROADMAP.md`. Curriculum topics and counts must be transcribed and verified from the relevant official NERDC documents per class and curriculum version. Do not claim an unverified topic count.
