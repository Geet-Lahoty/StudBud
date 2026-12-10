/**
 * StudBud – AI API Module
 *
 * This file contains every AI-related function the frontend needs.
 * It talks to the Supabase Edge Function ("ai") and returns
 * plain JavaScript objects. If VITE_USE_MOCK is "true" in .env,
 * all functions return hardcoded sample data so the rest of the
 * team can keep building without an API key.
 *
 * Exports: extractTopics, buildTasks, generateQuiz, parseJson
 */

import { supabase } from "../supabase";
import { formatLocalDate } from "../utils/dates";

// ──────────────────────────── config ────────────────────────────

/** When true, functions return fake data instead of hitting the Edge Function. */
const USE_MOCK = import.meta.env.VITE_USE_MOCK === "true";

// ──────────────────────────── helpers ───────────────────────────

/** Allowed image MIME types (the only formats we accept). */
const ALLOWED_TYPES = ["image/png", "image/jpeg", "image/webp"];

/**
 * Read a browser File object and return a Part the SDK / function can send.
 * The Part uses inlineData with the base64-encoded file content.
 */
function fileToPart(file) {
  return new Promise((resolve, reject) => {
    if (!ALLOWED_TYPES.includes(file.type)) {
      reject(new Error("Please upload a PNG, JPEG or WebP image."));
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      // reader.result is "data:<mime>;base64,<data>" – we only need <data>
      const base64 = reader.result.split(",")[1];
      resolve({
        inlineData: {
          mimeType: file.type,
          data: base64,
        },
      });
    };
    reader.onerror = () => reject(new Error("Could not read the file."));
    reader.readAsDataURL(file);
  });
}

const HIGH_DEMAND_RETRY_DELAYS = [3000, 6000, 12000, 20000, 30000, 30000];
export const SLOW_AI_MESSAGE =
  "The AI service is taking longer to respond due to high demand, please wait…";

export function isHighDemandError(err) {
  if (!err) return false;
  if (err.isHighDemand || err.status === 503) return true;
  return /high demand|model is overloaded|currently experiencing high demand|503|unavailable/i.test(
    err.message || ""
  );
}

function sleep(ms, signal) {
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve();
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function createAbortError() {
  const err = new Error("Aborted");
  err.name = "AbortError";
  return err;
}

/**
 * Single invocation of the deployed Supabase Edge Function 'ai'.
 * Supabase client automatically attaches the active user's session JWT.
 */
async function invokeEdgeFunctionOnce(action, payload) {
  const { data, error } = await supabase.functions.invoke("ai", {
    body: { action, payload },
  });

  if (error) {
    let errorMsg = error.message;
    const status = error.context?.status;
    try {
      if (error.context && typeof error.context.json === "function") {
        const body = await error.context.json();
        if (body.error) errorMsg = body.error;
      }
    } catch {
      // ignore
    }

    if (
      status === 401 ||
      errorMsg?.includes("401") ||
      errorMsg?.toLowerCase().includes("unauthorized")
    ) {
      const authErr = new Error(
        "Authentication failed or session expired. Please log in again."
      );
      authErr.status = 401;
      throw authErr;
    }
    if (status === 429 || errorMsg?.toLowerCase().includes("rate limit")) {
      const rateErr = new Error(
        "AI rate limit reached. Please wait a moment and try again."
      );
      rateErr.status = 429;
      throw rateErr;
    }

    const err = new Error(
      errorMsg || "Could not reach the AI service. Please try again."
    );
    err.status = status;
    err.isHighDemand =
      status === 503 ||
      /high demand|model is overloaded|currently experiencing high demand|503|unavailable/i.test(
        errorMsg || ""
      );
    throw err;
  }

  if (data?.text !== undefined) {
    return data.text;
  }

  if (data) {
    return data;
  }

  throw new Error("The AI returned an empty response. Please try again.");
}

/**
 * Invoke Edge Function with automatic background retries on 503 / High Demand.
 * Aborts immediately on any other error or when `signal` is aborted.
 */
async function callEdgeFunction(action, payload, { signal, onSlowRetry } = {}) {
  for (let attempt = 0; attempt <= HIGH_DEMAND_RETRY_DELAYS.length; attempt++) {
    if (signal?.aborted) throw createAbortError();

    try {
      return await invokeEdgeFunctionOnce(action, payload);
    } catch (err) {
      if (signal?.aborted) throw createAbortError();
      if (!isHighDemandError(err) || attempt >= HIGH_DEMAND_RETRY_DELAYS.length) {
        throw err;
      }
      onSlowRetry?.(SLOW_AI_MESSAGE, attempt + 1);
      await sleep(HIGH_DEMAND_RETRY_DELAYS[attempt], signal);
    }
  }
}

/**
 * Simulate network latency in mock mode (≈800 ms).
 */
function mockDelay() {
  return new Promise((resolve) => setTimeout(resolve, 800));
}

// ──────────────────────────── parseJson ─────────────────────────

/**
 * Strip markdown code fences or extract JSON from text and parse.
 * Handles cases where models wrap replies in ```json ... ``` or include conversational text.
 *
 * @param {string|object} text  Raw text from the model or parsed JSON.
 * @returns {object}            Parsed JavaScript object.
 * @throws {Error}              If valid JSON cannot be found and parsed.
 */
export function parseJson(text) {
  if (typeof text === "object" && text !== null) {
    return text;
  }

  if (!text || typeof text !== "string") {
    throw new Error("The AI returned an invalid answer. Please try again.");
  }
  const trimmed = text.trim();

  // 1. Direct parse attempt
  try {
    return JSON.parse(trimmed);
  } catch {
    // Continue
  }

  // 2. Extract from markdown code fence
  const codeBlockMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (codeBlockMatch && codeBlockMatch[1]) {
    try {
      return JSON.parse(codeBlockMatch[1].trim());
    } catch {
      // Continue
    }
  }

  // 3. Extract between outer braces { ... }
  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
    try {
      return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1));
    } catch {
      // Continue
    }
  }

  // 4. Extract between outer brackets [ ... ]
  const firstBracket = trimmed.indexOf("[");
  const lastBracket = trimmed.lastIndexOf("]");
  if (firstBracket !== -1 && lastBracket !== -1 && lastBracket > firstBracket) {
    try {
      return JSON.parse(trimmed.slice(firstBracket, lastBracket + 1));
    } catch {
      // Continue
    }
  }

  throw new Error("The AI returned an invalid answer. Please try again.");
}

// ──────────────────────────── mock data ─────────────────────────

const MOCK_SUBJECTS = {
  subjects: [
    {
      subject: "Data Structures",
      topics: [
        "Arrays and Linked Lists",
        "Stacks and Queues",
        "Trees",
        "Graphs",
        "Hash Tables",
      ],
    },
    {
      subject: "Operating Systems",
      topics: [
        "Process Management",
        "Memory Management",
        "File Systems",
        "Deadlocks",
      ],
    },
  ],
};

const MOCK_QUIZ = {
  questions: [
    {
      question: "What is the time complexity of searching in a balanced BST?",
      options: ["O(n)", "O(log n)", "O(n log n)", "O(1)"],
      answer_index: 1,
      explanation:
        "A balanced BST halves the search space at each level, giving O(log n).",
    },
    {
      question: "Which traversal visits the root node first?",
      options: ["Preorder", "Inorder", "Postorder", "Level-order"],
      answer_index: 0,
      explanation: "Preorder visits root, then left subtree, then right subtree.",
    },
    {
      question: "A full binary tree with n internal nodes has how many leaves?",
      options: ["n", "2n", "n + 1", "n - 1"],
      answer_index: 2,
      explanation: "A full binary tree always has exactly n + 1 leaf nodes.",
    },
    {
      question: "What data structure is used in BFS?",
      options: ["Stack", "Priority Queue", "Deque", "Queue"],
      answer_index: 3,
      explanation: "BFS uses a queue to process nodes level by level.",
    },
    {
      question: "Which tree property ensures O(log n) height?",
      options: [
        "Complete",
        "Balanced (AVL / Red-Black)",
        "Full",
        "Perfect",
      ],
      answer_index: 1,
      explanation:
        "Balanced trees like AVL and Red-Black guarantee O(log n) height.",
    },
  ],
};

// ──────────────────────────── validation ────────────────────────

/**
 * Check that a quiz object matches the expected shape:
 *   - exactly 5 questions
 *   - each has 4 non-empty string options
 *   - answer_index is 0–3
 *   - question and explanation are non-empty strings
 *
 * @returns {boolean} true if valid
 */
export function isValidQuiz(quiz) {
  if (!quiz || !Array.isArray(quiz.questions)) return false;
  if (quiz.questions.length !== 5) return false;

  return quiz.questions.every((q) => {
    if (typeof q.question !== "string" || q.question.trim() === "") return false;
    if (!Array.isArray(q.options) || q.options.length !== 4) return false;
    if (q.options.some((o) => typeof o !== "string" || o.trim() === ""))
      return false;
    const ansIdx = Number(q.answer_index);
    if (!Number.isInteger(ansIdx) || ansIdx < 0 || ansIdx > 3)
      return false;
    q.answer_index = ansIdx;
    if (typeof q.explanation !== "string" || q.explanation.trim() === "") {
      q.explanation = "Correct answer based on the topic.";
    }
    return true;
  });
}

// ──────────────────────── exported functions ────────────────────

/**
 * 1. extractTopics(syllabusFile)
 *
 * Takes a File object (image) from an <input type="file">,
 * sends it to the Edge Function with the extraction prompt,
 * and returns { subjects: [...] }.
 *
 * @param {File} syllabusFile  PNG, JPEG or WebP image of a syllabus.
 * @returns {Promise<{subjects: Array}>}
 */
export async function extractTopics(syllabusFile, options = {}) {
  // --- mock mode ---
  if (USE_MOCK) {
    await mockDelay();
    return structuredClone(MOCK_SUBJECTS);
  }

  // Convert the image file to a Part the SDK / backend understands
  const imagePart = await fileToPart(syllabusFile);

  // First attempt
  let text = await callEdgeFunction("extractTopics", { imagePart }, options);
  let result;

  try {
    result = parseJson(text);
  } catch {
    // Retry once if JSON was bad
    text = await callEdgeFunction("extractTopics", { imagePart }, options);
    result = parseJson(text); // throws if still bad
  }

  // Empty subjects means the image wasn't a recognisable syllabus
  if (
    !result.subjects ||
    !Array.isArray(result.subjects) ||
    result.subjects.length === 0
  ) {
    throw new Error(
      "Couldn't find a syllabus in that image. Try a clearer photo."
    );
  }

  return result;
}

/**
 * 2. buildTasks(subjectsWithDates)
 *
 * Pure date-spreading logic – no API call.
 * Distributes topics evenly from today up to two days before the exam,
 * then adds one "revision" task the day before the exam.
 *
 * @param {Array<{subject:string, exam_date:string, topics:string[]}>} subjectsWithDates
 * @returns {Array<{title:string, subject:string, study_date:string, exam_date:string, type:string}>}
 */
export function buildTasks(subjectsWithDates) {
  const tasks = [];

  // "today" in YYYY-MM-DD, using local time
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  for (const entry of subjectsWithDates) {
    const { subject, exam_date, topics } = entry;
    if (!topics || topics.length === 0) continue;

    const exam = new Date(exam_date + "T00:00:00");

    // Last study day is 2 days before the exam; revision is 1 day before.
    const revisionDay = new Date(exam);
    revisionDay.setDate(revisionDay.getDate() - 1);

    const lastStudyDay = new Date(exam);
    lastStudyDay.setDate(lastStudyDay.getDate() - 2);

    // If the exam is today or in the past, everything goes on today
    const start = new Date(today);
    const end =
      lastStudyDay >= today ? lastStudyDay : new Date(today);

    // Count how many study days are available (inclusive)
    const availableDays = Math.max(
      1,
      Math.round((end - start) / (1000 * 60 * 60 * 24)) + 1
    );

    // Spread topics across the available days
    for (let i = 0; i < topics.length; i++) {
      // Map topic index to a day index (wraps when more topics than days)
      const dayOffset = Math.floor((i * availableDays) / topics.length);
      const studyDate = new Date(start);
      studyDate.setDate(studyDate.getDate() + dayOffset);

      tasks.push({
        title: topics[i],
        subject,
        study_date: formatLocalDate(studyDate),
        exam_date,
        type: "study",
      });
    }

    // Revision task: day before the exam (or today if exam is today/past)
    const revisionDate =
      revisionDay >= today ? revisionDay : new Date(today);

    tasks.push({
      title: `Revision – ${subject}`,
      subject,
      study_date: formatLocalDate(revisionDate),
      exam_date,
      type: "revision",
    });
  }

  return tasks;
}

/**
 * 3. generateQuiz(subject, topic)
 *
 * Asks the Edge Function for 5 MCQ questions on the given topic.
 * Validates the response shape and retries once on failure.
 *
 * @param {string} subject  e.g. "Data Structures"
 * @param {string} topic    e.g. "Trees"
 * @returns {Promise<{questions: Array}>}
 */
export async function generateQuiz(subject, topic, options = {}) {
  // --- mock mode ---
  if (USE_MOCK) {
    await mockDelay();
    return structuredClone(MOCK_QUIZ);
  }

  // First attempt
  let text = await callEdgeFunction(
    "generateQuiz",
    { subject, topic },
    options
  );
  let quiz;

  try {
    quiz = parseJson(text);
  } catch {
    // Bad JSON – retry once
    text = await callEdgeFunction("generateQuiz", { subject, topic }, options);
    quiz = parseJson(text); // throws if still bad
  }

  if (isValidQuiz(quiz)) return quiz;

  // Validation failed – retry once
  try {
    text = await callEdgeFunction("generateQuiz", { subject, topic }, options);
    quiz = parseJson(text);
    if (isValidQuiz(quiz)) return quiz;
  } catch (err) {
    if (err?.name === "AbortError") throw err;
    // Continue to throw user-friendly error
  }

  throw new Error("The AI returned an invalid answer. Please try again.");
}
