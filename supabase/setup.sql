-- StudBud – Safe Idempotent Database Setup
-- Run this in the Supabase SQL Editor (https://app.supabase.com/)
-- Safe to re-run: preserves existing tables and data.
-- For a destructive dev-only wipe and recreate, use supabase/reset.sql instead.

-- ── 1. Create tasks table ───────────────────────────────────────────
CREATE TABLE IF NOT EXISTS tasks (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid        NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  title       text        NOT NULL,
  subject     text        NOT NULL DEFAULT 'General',
  study_date  date,
  exam_date   date,
  type        text        NOT NULL DEFAULT 'study'
                          CHECK (type IN ('study', 'revision', 'exam')),
  status      text        NOT NULL DEFAULT 'todo'
                          CHECK (status IN ('todo', 'in_progress', 'done')),
  quiz_score  int         CHECK (quiz_score IS NULL OR (quiz_score >= 0 AND quiz_score <= 5)),
  cached_quiz jsonb,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- Ensure column exists when re-running setup on an existing table
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS cached_quiz jsonb;

-- Index for ordering by study_date and querying per user
CREATE INDEX IF NOT EXISTS idx_tasks_user_date ON tasks (user_id, study_date);

-- ── 2. Create quiz_attempts table ───────────────────────────────────
CREATE TABLE IF NOT EXISTS quiz_attempts (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid        NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  task_id     uuid        NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  score       int         NOT NULL CHECK (score >= 0 AND score <= total),
  total       int         NOT NULL DEFAULT 5 CHECK (total > 0),
  passed      boolean     NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- Index for querying attempts per user and task
CREATE INDEX IF NOT EXISTS idx_quiz_attempts_user_task ON quiz_attempts (user_id, task_id);

-- ── 3. Enable Row Level Security (RLS) ──────────────────────────────
ALTER TABLE tasks          ENABLE ROW LEVEL SECURITY;
ALTER TABLE quiz_attempts  ENABLE ROW LEVEL SECURITY;

-- ── 4. RLS Policies ─────────────────────────────────────────────────
DROP POLICY IF EXISTS "Users manage own tasks" ON tasks;
CREATE POLICY "Users manage own tasks" ON tasks
  FOR ALL
  USING       (auth.uid() = user_id)
  WITH CHECK  (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users manage own quiz_attempts" ON quiz_attempts;
CREATE POLICY "Users manage own quiz_attempts" ON quiz_attempts
  FOR ALL
  USING       (auth.uid() = user_id)
  WITH CHECK  (auth.uid() = user_id);
