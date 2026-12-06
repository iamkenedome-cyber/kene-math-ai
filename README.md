# Kene Math AI
A KeneTech mathematics learning platform, built as a mobile-first static website.

## Supabase connection included
- Supabase Auth signup and login using email + password.
- No email verification flow (the Supabase Email provider's **Confirm email** setting must remain OFF).
- Session persistence and automatic session restoration after refresh.
- Secure sign-out.
- Learner profile retrieval from `public.profiles`.
- Helpers for saving and retrieving learner progress in `public.learning_records`.
- The frontend uses only the Supabase project URL and publishable key. Never add a `service_role` or secret key to browser code.

## Required Supabase database setup
The project expects these tables and policies to exist:

### `profiles`
- `id uuid` primary key referencing `auth.users(id)`
- `full_name text`, `email text`, `education_level text`, `class_level text`, `created_at timestamptz`
- RLS enabled; authenticated users may select/update only the row where `auth.uid() = id`.
- A signup trigger should create a profile from auth user metadata. If no profile exists, the frontend attempts a one-time insert for that signed-in user.

### `learning_records`
- `id uuid` primary key, `user_id uuid` referencing `auth.users(id)`, `record_type text`, `topic text`, `score numeric`, `total numeric`, `details jsonb`, `created_at timestamptz`
- RLS enabled; authenticated users may select/insert/update/delete only rows where `auth.uid() = user_id`.

The SQL previously supplied during setup creates these tables, RLS policies, grants, and profile trigger. Do not rerun it blindly if the tables already exist. Verify the policies are present in Supabase Table Editor first.

## Frontend configuration
`supabase-config.js` contains the Supabase project URL and publishable key. A publishable key is designed for browser use, but it is safe only when RLS is enabled and correctly configured. Do not put database passwords, `service_role` keys, or other secret keys in this repository.

## Deploy on Vercel
This is a static HTML/CSS/JavaScript project. Import the GitHub repository into Vercel with Framework Preset `Other`; leave Build Command, Output Directory and Install Command empty. Commit/push all files in this folder to the repository root (including `supabase-config.js`).

## Current feature boundaries
The supplied interface includes Dashboard, AI Tutor, Learning Centre, Practice Centre, Exam Preparation, Math Laboratory and Teacher Question Centre sections. This update connects accounts and learner-record storage; it does **not** implement the Gemini tutor, full lessons/question banks, exam engine, calculators/graphing tools, teacher paper builder or PDF export. Those need separate development. No Gemini API key is included in this ZIP.

## Child privacy
Collect only information needed to operate the learner account. Keep RLS enabled, do not expose private learner records publicly, and obtain appropriate parent/guardian consent where required for children.


## Authentication troubleshooting update
The app now loads the Supabase client dynamically and displays a startup error if the CDN/module cannot load. Signup and login forms prevent accidental page reloads while the client initializes.


## Authentication loading fix
The Supabase browser SDK is loaded before the application script using the official jsDelivr UMD build. The signup/login tabs initialize independently of the SDK so they remain clickable even if the CDN is unavailable. Public project URL and publishable key are configured in `supabase-config.js`; do not place a service-role or secret key in frontend files.


## Gemini AI tutor (Vercel)
The tutor uses the Vercel serverless function at `/api/chat` and keeps `GEMINI_API_KEY` server-side. Configure these Vercel environment variables for Production, Preview and Development:
- `GEMINI_API_KEY`: your Google AI Studio key (secret; never commit it)
- `SUPABASE_URL`: same project URL used by the frontend
- `SUPABASE_ANON_KEY`: Supabase publishable/anon key (not service role)
Redeploy after changing environment variables. The API verifies the Supabase access token before forwarding prompts to Gemini. The browser uses KaTeX to render LaTeX math. This requires Vercel's Node.js serverless-function support; deploy the repository root containing `api/chat.js`.
