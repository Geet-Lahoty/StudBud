# StudBud – AI-Powered Exam Prep System

StudBud is an exam preparation assistant built for university students. It transforms syllabus photos into structured study schedules, lets you manage tasks on a Kanban board, and enforces mastery through AI-generated quiz gates before tasks can be completed.

---

## Features

- **Syllabus Image Extraction & Review**: Upload (click or drag-and-drop) PNG, JPEG, or WebP syllabus images to extract subjects and topics via the Supabase `ai` Edge Function (`gemma-4-26b-a4b-it`), then rename subjects, edit/add/remove topics, and set exam dates before generating tasks.
- **Automated Schedule Generation**: Distributes topics evenly from today up to 2 days before each exam, automatically scheduling a dedicated revision task the day before the exam.
- **Study Kanban Board**: Compact 3-column workflow (`To Do`, `In Progress`, `Done`) with subject color badges, urgency indicators, subject filtering, hover-reveal primary actions, a three-dot menu for editing/deleting tasks, and manual task creation (`+ Add Task`).
- **Mastery Quiz Gates & Attempt History**: Moving a card from `In Progress` to `Done` requires passing a 5-question AI-generated multiple-choice quiz (minimum 4/5 score). Every attempt is saved in Supabase (`quiz_attempts`) and viewable inside the quiz modal.
- **Timetable Dashboard**: Real-time summary cards (`Due Today`, `Done Today`, `Behind Schedule`), overall completion progress, subject exam countdowns, overdue items, and a 7-day / full upcoming schedule.
- **Multi-User Auth & Isolation**: Powered by Supabase Auth (email/password sign-up, sign-in, and password reset/recovery) and PostgreSQL Row Level Security (RLS).

---

## Tech Stack

- **Frontend**: React 19, Vite, Tailwind CSS (v4)
- **Database & Auth**: Supabase (`@supabase/supabase-js`) with Row Level Security (RLS)
- **AI Backend**: Supabase Edge Function ([`supabase/functions/ai/index.ts`](supabase/functions/ai/index.ts)) calling Google's Gemini API (`gemma-4-26b-a4b-it`) with `GEMINI_API_KEY` stored in Supabase secrets

---

## Environment Variables

Create a `.env` file in the project root based on [`.env.example`](.env.example):

| Variable | Description | Used In |
|---|---|---|
| `VITE_SUPABASE_URL` | Your Supabase project URL | `src/supabase.js` |
| `VITE_SUPABASE_ANON_KEY` | Supabase anonymous / public API key | `src/supabase.js` |
| `VITE_USE_MOCK` | Set to `"true"` to use sample mock data without calling the Edge Function | `src/api/ai.js` |
| `VITE_DEMO_MODE` | Set to `"true"` to enable a `"Skip quiz (demo)"` button in the quiz modal | `src/components/QuizModal.jsx` |

> **AI Secret**: `GEMINI_API_KEY` is stored exclusively as a Supabase Edge Function secret (`supabase secrets set GEMINI_API_KEY="..."`), never in the frontend `.env`.

---

## Getting Started

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Database & Edge Function
1. Run the safe, idempotent SQL script in [`supabase/setup.sql`](supabase/setup.sql) (or [`supabase/migrations/001_initial_schema.sql`](supabase/migrations/001_initial_schema.sql)) inside your [Supabase SQL Editor](https://supabase.com/dashboard).
2. Deploy [`supabase/functions/ai/index.ts`](supabase/functions/ai/index.ts) as the `ai` Edge Function and set `GEMINI_API_KEY` in **Edge Functions → Secrets**. See [`MANUAL_STEPS.md`](MANUAL_STEPS.md) for full details.

### 3. Configure `.env`
```bash
cp .env.example .env
# Fill in VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY
```

### 4. Run Locally
```bash
npm run dev
```
Open `http://localhost:5173` in your browser.

### 5. Lint & Build for Production
```bash
npm run lint
npm run build
npm run preview
```

---

## Security

- **Server-Side AI Proxy**: All Gemini API calls, prompts, input validation, and JWT session verification (`supabase.auth.getUser`) live in [`supabase/functions/ai/index.ts`](supabase/functions/ai/index.ts). `GEMINI_API_KEY` never enters the client bundle.
- **Supabase Anon Key & RLS**: `VITE_SUPABASE_ANON_KEY` is safe to expose in the frontend because Row Level Security (RLS) is enabled on both `tasks` and `quiz_attempts`, restricting all operations to `auth.uid() = user_id`.
- **Vite Env Exposure**: [`vite.config.js`](vite.config.js) restricts `envPrefix` to `VITE_`, `SUPABASE_URL`, and `SUPABASE_ANON_KEY` so server-only `SUPABASE_*` secrets (such as `SUPABASE_SERVICE_ROLE_KEY`) are never bundled.
