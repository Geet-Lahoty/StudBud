import { generateQuiz, isValidQuiz } from "./ai";
import { saveTaskCachedQuiz } from "./tasks";

const inFlight = new Map(); // taskId -> { promise, controller, isBackground }
const localCache = new Map();

function taskKey(task) {
  return `${task.subject || ""}::${task.title || ""}`;
}

function cancelInFlight(taskId) {
  const entry = inFlight.get(taskId);
  if (entry) {
    entry.controller.abort();
    inFlight.delete(taskId);
  }
}

/**
 * Return cached quiz for a task if valid (either from Supabase row or memory).
 */
export function getCachedQuiz(task) {
  if (!task) return null;
  if (isValidQuiz(task.cached_quiz)) return task.cached_quiz;

  const mem = localCache.get(task.id);
  if (mem && mem.key === taskKey(task) && isValidQuiz(mem.quiz)) {
    return mem.quiz;
  }
  return null;
}

export function clearTaskQuizCache(taskId) {
  cancelInFlight(taskId);
  localCache.delete(taskId);
}

export function clearAllQuizCache() {
  for (const entry of inFlight.values()) {
    entry.controller.abort();
  }
  inFlight.clear();
  localCache.clear();
}

async function generateAndPersist(task, options) {
  const quiz = await generateQuiz(task.subject, task.title, options);
  localCache.set(task.id, { key: taskKey(task), quiz });
  try {
    await saveTaskCachedQuiz(task.id, quiz);
  } catch {
    // Non-fatal if DB column isn't migrated yet or offline; memory cache still works
  }
  return quiz;
}

/**
 * Background prefetch when moving a task to "in_progress".
 * Retries automatically on 503 High Demand inside generateQuiz/callEdgeFunction.
 * Never throws so the board remains quiet on failure.
 */
export async function prefetchQuizForTask(task) {
  if (!task?.id) return null;
  const cached = getCachedQuiz(task);
  if (cached) return cached;

  if (inFlight.has(task.id)) {
    try {
      return await inFlight.get(task.id).promise;
    } catch {
      return null;
    }
  }

  const controller = new AbortController();
  const promise = generateAndPersist(task, { signal: controller.signal }).finally(
    () => {
      if (inFlight.get(task.id)?.controller === controller) {
        inFlight.delete(task.id);
      }
    }
  );

  inFlight.set(task.id, { promise, controller, isBackground: true });

  try {
    return await promise;
  } catch {
    return null;
  }
}

/**
 * Load quiz for QuizModal:
 *  - Returns cached quiz immediately unless forceRefresh is true.
 *  - Reuses an active foreground request (e.g. React StrictMode double mount).
 *  - Replaces any sleeping background prefetch so the modal starts immediately
 *    and receives `onSlowRetry` feedback if Gemini returns 503 High Demand.
 */
export async function loadQuizForTask(
  task,
  { forceRefresh = false, signal, onSlowRetry } = {}
) {
  if (!forceRefresh) {
    const cached = getCachedQuiz(task);
    if (cached) return cached;

    const existing = inFlight.get(task.id);
    if (
      existing &&
      !existing.isBackground &&
      !existing.controller.signal.aborted
    ) {
      return existing.promise;
    }
    if (existing) {
      cancelInFlight(task.id);
    }
  } else {
    clearTaskQuizCache(task.id);
  }

  const controller = new AbortController();
  const abortAndClean = () => {
    controller.abort();
    if (inFlight.get(task.id)?.controller === controller) {
      inFlight.delete(task.id);
    }
  };
  if (signal) {
    if (signal.aborted) abortAndClean();
    else signal.addEventListener("abort", abortAndClean, { once: true });
  }

  const promise = generateAndPersist(task, {
    signal: controller.signal,
    onSlowRetry,
  }).finally(() => {
    if (inFlight.get(task.id)?.controller === controller) {
      inFlight.delete(task.id);
    }
  });

  inFlight.set(task.id, { promise, controller, isBackground: false });
  return promise;
}
