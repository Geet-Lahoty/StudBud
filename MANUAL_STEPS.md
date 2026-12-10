# StudBud – Manual Configuration & Setup Checklist

This document details the steps that require manual configuration in your Supabase, Google AI Studio, and hosting dashboards.

---

### 1. Database Schema & Policies (Supabase SQL Editor)
1. Open your [Supabase Dashboard](https://supabase.com/dashboard) and select your project.
2. Navigate to **SQL Editor** in the left sidebar.
3. Click **New query**, paste the contents of [`supabase/setup.sql`](supabase/setup.sql) (or [`supabase/migrations/001_initial_schema.sql`](supabase/migrations/001_initial_schema.sql)), and click **Run**.
   - `setup.sql` is non-destructive (`CREATE TABLE IF NOT EXISTS`).
   - Only use [`supabase/reset.sql`](supabase/reset.sql) in development when you intentionally want to drop and wipe all tables.
4. Verify that:
   - Tables `tasks` and `quiz_attempts` exist.
   - Row Level Security (RLS) is enabled on both tables.
   - Policies `"Users manage own tasks"` and `"Users manage own quiz_attempts"` are active.

---

### 2. Deploy the `ai` Edge Function & Secret
1. In **Supabase Dashboard → Edge Functions**, deploy [`supabase/functions/ai/index.ts`](supabase/functions/ai/index.ts) under the function name **`ai`** (or via CLI: `npx supabase functions deploy ai`).
2. In **Edge Functions → Secrets** (or via CLI: `npx supabase secrets set GEMINI_API_KEY="your-key"`), set **`GEMINI_API_KEY`** to your Google AI Studio API key without surrounding quotes.

---

### 3. Configure Supabase Authentication (Email/Password & Password Reset)
1. In your Supabase Dashboard, go to **Authentication → URL Configuration**.
2. Set **Site URL** to `http://localhost:5173` for local development (or your production URL after deploying).
3. Under **Redirect URLs**, add:
   - `http://localhost:5173`
   - `http://localhost:5173/**`
   - (And your production domain once deployed — required for email confirmations and password reset links.)
4. Under **Authentication → Providers → Email**, verify email/password sign-up and confirmation behavior match your preference.

---

### 4. Configure Frontend Environment Variables
1. Ensure your local `.env` (and hosting dashboard variables) contain:
   ```bash
   VITE_SUPABASE_URL=https://<your-project-ref>.supabase.co
   VITE_SUPABASE_ANON_KEY=<your-anon-key>
   VITE_USE_MOCK=false
   VITE_DEMO_MODE=false
   ```
2. In local development without hitting the Edge Function, set `VITE_USE_MOCK=true` to test extraction and quiz flows with sample data.
3. For demoing without taking full quizzes, set `VITE_DEMO_MODE=true` to enable the `"Skip quiz (demo)"` button.

---

### 5. Check API & Tier Quotas
1. **Google AI Studio (`gemma-4-26b-a4b-it`)**: Monitor your project's RPM/RPD rate limits.
2. **Supabase**: Monitor database size, Edge Function invocations, and auth email rate limits on your plan.
