# Kene Math AI
A KeneTech mathematics learning platform starter.

## Current frontend
- Responsive dashboard and learning-section navigation
- Light/dark theme toggle with device preference persistence
- Welcome/profile entry page using the supplied children-learning photo
- Local prototype profile creation and return-by-email flow

## Important account and privacy limitations
The current profile flow is a **frontend prototype only**. It stores a learner's name, email and learning level in the browser's local storage on that device. It does not verify email, provide secure authentication, synchronise records between devices, or securely protect private student records. The login-by-email flow is only a local demo and must not be treated as production account security.

Before collecting real learner accounts or learning histories, connect a trusted authentication provider and database. Use server-managed sessions, secure password hashing if passwords are introduced, access controls so learners can only access their own records, and appropriate parental/guardian consent and data minimisation for children. Never store plaintext passwords or expose private records in frontend code.

## Deploy on Vercel
This is a static HTML/CSS/JS project. Import the repository into Vercel with Framework Preset `Other`; leave Build Command, Output Directory and Install Command empty for this current structure.

## Not yet connected
Gemini AI, persistent cloud database, secure authentication, email delivery, AI question generation, PDF export and cross-device learning history require later backend implementation.
