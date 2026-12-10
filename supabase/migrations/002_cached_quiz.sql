-- StudBud – Add cached_quiz column for background quiz prefetching
ALTER TABLE tasks
  ADD COLUMN IF NOT EXISTS cached_quiz jsonb;
