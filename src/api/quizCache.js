import { generateQuiz, isValidQuiz } from "./ai";
import { saveTaskCachedQuiz } from "./tasks";

const inFlight = new Map();
const localCache = new Map();
const backgroundTokens = new Map();

// Backoff delays (ms) when Gemini reports "High demand" / 503
const HIGH_DEMAND_RETRY_DELAYS = [3000, 6000, 12000, 20000, 30000, 30000];

function taskKey(task) {
  return `${task.subject || ""}::${task.title || ""}`;
}

function isHighDemandError(err) {
  if (!err) return false;
  if (err.isHighDemand || err.status === 503) return true;
  return /high demand|model is overloaded|currently experiencing high demand|503|unavailable/i.test(
    err.message || ""
  );
}

function sleep(ms, signal) {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

function cancelBackgroundPrefetch(taskId) {
  const controller = backgroundTokens.get(taskId);
  if (controller) {
    controller.abort();
    backgroundTokens.delete(taskId);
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
  cancelBackgroundPrefetch(taskId);
  inFlight.delete(taskId);
  localCache.delete(taskId);
}

export function clearAllQuizCache() {
  for (const controller of backgroundTokens.values()) {
    controller.abort();
  }
  backgroundTokens.clear();
  inFlight.clear();
  localCache.clear();
}

async function generateAndPersist(task) {
  const quiz = await generateQuiz(task.subject, task.title);
  localCache.set(task.id, { key: taskKey(task), quiz });
  try {
    await saveTaskCachedQuiz(task.id, quiz);
  } catch {
    // Non-fatal if DB column isn't migrated yet or offline; memory cache still works
  }
  return quiz;
}

function runSingleGeneration(task) {
  if (inFlight.has(task.id)) {
    return inFlight.get(task.id);
  }
  const promise = generateAndPersist(task).finally(() => {
    inFlight.delete(task.id);
  });
  inFlight.set(task.id, promise);
  return promise;
}

/**
 * Background prefetch when moving a task to "in_progress".
 * Retries repeatedly with backoff ONLY on Gemini "High demand" (503) errors.
 * Aborts immediately on any other error or if cancelled (delete/edit/done/modal open).
 */
export async function prefetchQuizForTask(task) {
  if (!task?.id) return null;
  const cached = getCachedQuiz(task);
  if (cached) return cached;

  // Cancel any stale background loop for this task before starting a new one
  cancelBackgroundPrefetch(task.id);
  const controller = new AbortController();
  backgroundTokens.set(task.id, controller);

  try {
    for (let attempt = 0; attempt <= HIGH_DEMAND_RETRY_DELAYS.length; attempt++) {
      if (controller.signal.aborted) return null;

      try {
        return await runSingleGeneration(task);
      } catch (err) {
        // Abort immediately for any non-high-demand error
        if (!isHighDemandError(err) || controller.signal.aborted) {
          return null;
        }
        if (attempt >= HIGH_DEMAND_RETRY_DELAYS.length) {
          return null;
        }
        await sleep(HIGH_DEMAND_RETRY_DELAYS[attempt], controller.signal);
      }
    }
    return null;
  } finally {
    if (backgroundTokens.get(task.id) === controller) {
      backgroundTokens.delete(task.id);
    }
  }
}

/**
 * Load quiz for QuizModal:
 *  - Returns cached quiz immediately unless forceRefresh is true.
 *  - Shares any currently active network request for this task.
 *  - Cancels any sleeping background retry loop so the modal tries immediately.
 */
export async function loadQuizForTask(task, { forceRefresh = false } = {}) {
  cancelBackgroundPrefetch(task.id);

  if (!forceRefresh) {
    const cached = getCachedQuiz(task);
    if (cached) return cached;
  } else {
    inFlight.delete(task.id);
    localCache.delete(task.id);
  }

  return runSingleGeneration(task);
}
