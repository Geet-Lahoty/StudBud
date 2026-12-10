# StudBud — Database Design

> **Status:** Implemented Production Schema
>
> **Purpose:** Single source of truth for the StudBud database structure (aligned with [`supabase/migrations/001_initial_schema.sql`](supabase/migrations/001_initial_schema.sql) and [`supabase/setup.sql`](supabase/setup.sql)).

------------------------------------------------------------------------

## 1. Product Model

StudBud organizes study plans directly around the authenticated user:

```text
auth.users
  │
  ├── tasks (Study / Revision / Exam tasks)
  │     ├── status: todo | in_progress | done
  │     ├── type: study | revision | exam
  │     └── quiz_score: 0..5 (set upon passing)
  │
  └── quiz_attempts (Gate attempts per task)
        ├── score: 0..total
        ├── total: > 0 (default 5)
        └── passed: true | false (pass threshold ≥ 4/5)
```

The system flow:
1. Student authenticates via Supabase Auth (email/password sign-up, sign-in, or password recovery).
2. Student uploads a syllabus image (or creates tasks manually on the Kanban board). For images, the `ai` Edge Function extracts subjects and topics.
3. Student edits topics/subjects if needed, sets exam dates per subject, and generates tasks (`study` days + a `revision` day before the exam).
4. Student moves a task from `todo` to `in_progress` on the Kanban board.
5. To complete a task and move it to `done`, the student must pass an AI-generated 5-question mastery quiz (score ≥ 4/5).
6. Each attempt is logged in `quiz_attempts`, and passing updates `tasks.status = 'done'` with `tasks.quiz_score`.

------------------------------------------------------------------------

## 2. Database Technology

- **Database:** PostgreSQL (via Supabase)
- **Auth:** Supabase Auth (`auth.users`)
- **Primary Key:** UUID (`gen_random_uuid()`)
- **Row Level Security (RLS):** Strictly enforced on all application tables (`auth.uid() = user_id`)

------------------------------------------------------------------------

## 3. Tables

### Table 1: `tasks`

Stores every study, revision, and exam task created for a student.

| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | `uuid` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Unique Task ID |
| `user_id` | `uuid` | `NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE` | Owner ID |
| `title` | `text` | `NOT NULL` | Task title / topic name |
| `subject` | `text` | `NOT NULL DEFAULT 'General'` | Subject name |
| `study_date` | `date` | `nullable` | Planned study date |
| `exam_date` | `date` | `nullable` | Subject exam date |
| `type` | `text` | `NOT NULL DEFAULT 'study' CHECK (type IN ('study', 'revision', 'exam'))` | Task category |
| `status` | `text` | `NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'in_progress', 'done'))` | Kanban column |
| `quiz_score` | `int` | `nullable CHECK (quiz_score IS NULL OR (quiz_score >= 0 AND quiz_score <= 5))` | Passing quiz score (0–5) |
| `cached_quiz` | `jsonb` | `nullable` | Prefetched 5-question quiz payload |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` | Creation timestamp |

#### SQL Definition
```sql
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

CREATE INDEX IF NOT EXISTS idx_tasks_user_date ON tasks (user_id, study_date);
```

------------------------------------------------------------------------

### Table 2: `quiz_attempts`

Tracks every student attempt on a topic mastery quiz gate.

| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | `uuid` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Unique Attempt ID |
| `user_id` | `uuid` | `NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE` | Student ID |
| `task_id` | `uuid` | `NOT NULL REFERENCES tasks(id) ON DELETE CASCADE` | Associated Task |
| `score` | `int` | `NOT NULL CHECK (score >= 0 AND score <= total)` | Questions answered correctly |
| `total` | `int` | `NOT NULL DEFAULT 5 CHECK (total > 0)` | Total questions in quiz |
| `passed` | `boolean` | `NOT NULL` | True if score ≥ 4 |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` | Attempt timestamp |

#### SQL Definition
```sql
CREATE TABLE IF NOT EXISTS quiz_attempts (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid        NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  task_id     uuid        NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  score       int         NOT NULL CHECK (score >= 0 AND score <= total),
  total       int         NOT NULL DEFAULT 5 CHECK (total > 0),
  passed      boolean     NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_quiz_attempts_user_task ON quiz_attempts (user_id, task_id);
```

------------------------------------------------------------------------

## 4. Row Level Security (RLS)

All tables enforce Row Level Security ensuring students can only access their own data (`SELECT`, `INSERT`, `UPDATE`, `DELETE`):

```sql
ALTER TABLE tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE quiz_attempts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own tasks" ON tasks;
CREATE POLICY "Users manage own tasks" ON tasks
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users manage own quiz_attempts" ON quiz_attempts;
CREATE POLICY "Users manage own quiz_attempts" ON quiz_attempts
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);
```
