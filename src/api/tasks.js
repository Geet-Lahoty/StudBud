/**
 * StudBud – Data Layer
 *
 * Every Supabase call for the tasks and quiz_attempts tables
 * goes through this file. Components import from here and
 * never talk to Supabase directly (except auth).
 */

import { supabase } from "../supabase";

/** Load all tasks for the current user, ordered by study_date. */
export async function loadTasks() {
  const { data, error } = await supabase
    .from("tasks")
    .select("*")
    .order("study_date", { ascending: true });

  if (error) throw new Error(error.message);
  return data || [];
}

/**
 * Insert multiple tasks at once.
 * Ensures user_id is attached so RLS checks pass reliably.
 */
export async function addTasks(tasks) {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const tasksToInsert = tasks.map((t) => ({
    ...t,
    ...(user?.id ? { user_id: user.id } : {}),
  }));

  const { data, error } = await supabase
    .from("tasks")
    .insert(tasksToInsert)
    .select();

  if (error) throw new Error(error.message);
  return data || [];
}

/** Create a single task. */
export async function createTask(task) {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data, error } = await supabase
    .from("tasks")
    .insert({
      ...task,
      ...(user?.id ? { user_id: user.id } : {}),
    })
    .select()
    .single();

  if (error) throw new Error(error.message);
  return data;
}

/** Update editable fields on a task (clears cached_quiz if topic/subject changed). */
export async function updateTask(id, updates) {
  const shouldClearQuiz =
    (updates.title !== undefined || updates.subject !== undefined) &&
    updates.cached_quiz === undefined;

  const payload = shouldClearQuiz
    ? { ...updates, cached_quiz: null }
    : updates;

  let { data, error } = await supabase
    .from("tasks")
    .update(payload)
    .eq("id", id)
    .select()
    .single();

  if (error?.message?.includes("cached_quiz") && shouldClearQuiz) {
    ({ data, error } = await supabase
      .from("tasks")
      .update(updates)
      .eq("id", id)
      .select()
      .single());
  }

  if (error) throw new Error(error.message);
  return data;
}

/** Persist a prefetched quiz payload onto a task row. */
export async function saveTaskCachedQuiz(id, quiz) {
  const { data, error } = await supabase
    .from("tasks")
    .update({ cached_quiz: quiz })
    .eq("id", id)
    .select()
    .single();

  if (error) throw new Error(error.message);
  return data;
}

/** Delete a task by ID. */
export async function deleteTask(id) {
  const { error } = await supabase.from("tasks").delete().eq("id", id);

  if (error) throw new Error(error.message);
}

/** Delete all tasks belonging to the current user (cascades to quiz_attempts). */
export async function deleteAllTasks() {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let query = supabase.from("tasks").delete();
  if (user?.id) {
    query = query.eq("user_id", user.id);
  } else {
    query = query.not("id", "is", null);
  }

  const { error } = await query;
  if (error) throw new Error(error.message);
}

/** Load all quiz attempts for the current user, newest first. */
export async function loadQuizAttempts() {
  const { data, error } = await supabase
    .from("quiz_attempts")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) throw new Error(error.message);
  return data || [];
}

/** Update only the status column of one task. */
export async function updateTaskStatus(id, status) {
  const { data, error } = await supabase
    .from("tasks")
    .update({ status })
    .eq("id", id)
    .select()
    .single();

  if (error) throw new Error(error.message);
  return data;
}

/** Save a quiz attempt row. */
export async function saveQuizAttempt(taskId, score, total, passed) {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data, error } = await supabase
    .from("quiz_attempts")
    .insert({
      task_id: taskId,
      score,
      total,
      passed,
      ...(user?.id ? { user_id: user.id } : {}),
    })
    .select()
    .single();

  if (error) throw new Error(error.message);
  return data;
}

/**
 * Mark a task as done with its quiz score.
 * Called after a quiz is passed (score >= 4).
 */
export async function markTaskDone(id, score) {
  let { data, error } = await supabase
    .from("tasks")
    .update({ status: "done", quiz_score: score, cached_quiz: null })
    .eq("id", id)
    .select()
    .single();

  if (error?.message?.includes("cached_quiz")) {
    ({ data, error } = await supabase
      .from("tasks")
      .update({ status: "done", quiz_score: score })
      .eq("id", id)
      .select()
      .single());
  }

  if (error) throw new Error(error.message);
  return data;
}
