const MODEL = "gemma-4-26b-a4b-it";
const ALLOWED_MIME_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);
const MAX_BASE64_LENGTH = 14_000_000; // ~10 MB decoded
const MAX_TEXT_LENGTH = 200;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const EXTRACTION_PROMPT = `You are helping a university student plan exam preparation.
Look at the attached syllabus image and extract the study topics for each subject.

Return ONLY valid JSON, with no extra text and no markdown fences, in exactly this format:
{"subjects":[{"subject":"Subject name","topics":["Topic 1","Topic 2"]}]}

Rules:
- Group topics under the correct subject.
- Use short topic names (under 60 characters).
- Merge very small sub-topics into one topic.
- Use between 1 and 12 topics per subject.
- If the image is unreadable or is not a syllabus, return {"subjects":[]}.`;

function buildQuizPrompt(subject: string, topic: string): string {
  return `You are an exam question writer for university students.
Write 5 multiple-choice questions on this topic.

Subject: ${subject}
Topic: ${topic}

Return ONLY valid JSON, with no extra text and no markdown fences, in exactly this format:
{"questions":[{"question":"...","options":["A","B","C","D"],"answer_index":0,"explanation":"one short sentence"}]}

Rules:
- Exactly 5 questions, each with exactly 4 options.
- Exactly one option is correct. answer_index is the position (0 to 3) of the correct option.
- Vary the position of the correct answer across questions.
- University exam difficulty, mix of concept and application questions.
- The wrong options must be plausible, not silly.
- Do not use "all of the above" or "none of the above".`;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

async function verifyUser(
  supabaseUrl: string,
  supabaseAnonKey: string,
  authHeader: string,
): Promise<boolean> {
  const res = await fetch(`${supabaseUrl}/auth/v1/user`, {
    headers: {
      Authorization: authHeader,
      apikey: supabaseAnonKey,
    },
  });
  return res.ok;
}

async function callGemini(
  apiKey: string,
  parts: Array<Record<string, unknown>>,
): Promise<Response | string> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`;

  let upstream: Response;
  try {
    upstream = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey.trim(),
      },
      body: JSON.stringify({
        contents: [{ parts }],
      }),
    });
  } catch (err) {
    console.error("Gemini fetch failed:", err);
    return jsonResponse(
      { error: "Network error reaching AI service. Please try again." },
      502,
    );
  }

  const rawBody = await upstream.text();
  let data: Record<string, unknown> | null = null;
  try {
    data = rawBody ? JSON.parse(rawBody) : null;
  } catch {
    data = null;
  }

  if (!upstream.ok) {
    const upstreamErr = data?.error as { message?: string } | undefined;
    console.error("Gemini upstream error:", upstream.status, rawBody);

    if (upstream.status === 429) {
      return jsonResponse(
        { error: "AI rate limit reached. Please wait a moment and try again." },
        429,
      );
    }

    const detail = upstreamErr?.message
      ? `AI error (${upstream.status}): ${upstreamErr.message}`
      : `AI service error (${upstream.status}).`;

    const isHighDemand =
      upstream.status === 503 ||
      /high demand|overloaded|unavailable/i.test(detail);

    return jsonResponse({ error: detail }, isHighDemand ? 503 : 502);
  }

  const candidates = data?.candidates as
    | Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }>
    | undefined;
  const responseParts = candidates?.[0]?.content?.parts;
  const text = Array.isArray(responseParts)
    ? responseParts
        .filter((p) => !p?.thought && typeof p?.text === "string")
        .map((p) => p.text)
        .join("")
    : "";

  if (!text) {
    console.error("Gemini empty response:", rawBody);
    return jsonResponse(
      { error: "The AI returned an empty response. Please try again." },
      502,
    );
  }

  return text;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed." }, 405);
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return jsonResponse({ error: "Unauthorized" }, 401);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const geminiApiKey = Deno.env.get("GEMINI_API_KEY");

    if (!supabaseUrl || !supabaseAnonKey || !geminiApiKey) {
      console.error("Missing env vars:", {
        hasUrl: Boolean(supabaseUrl),
        hasAnonKey: Boolean(supabaseAnonKey),
        hasGeminiKey: Boolean(geminiApiKey),
      });
      return jsonResponse(
        { error: "Server configuration is incomplete." },
        500,
      );
    }

    const validUser = await verifyUser(supabaseUrl, supabaseAnonKey, authHeader);
    if (!validUser) {
      return jsonResponse({ error: "Unauthorized" }, 401);
    }

    let body: { action?: unknown; payload?: Record<string, unknown> };
    try {
      body = await req.json();
    } catch {
      return jsonResponse({ error: "Invalid JSON request body." }, 400);
    }

    const { action, payload } = body ?? {};
    if (!payload || typeof payload !== "object") {
      return jsonResponse({ error: "Missing payload." }, 400);
    }

    if (action === "extractTopics") {
      const imagePart = payload.imagePart as
        | { inlineData?: { mimeType?: unknown; data?: unknown } }
        | undefined;
      const mimeType = imagePart?.inlineData?.mimeType;
      const rawData = imagePart?.inlineData?.data;

      if (typeof mimeType !== "string" || !ALLOWED_MIME_TYPES.has(mimeType)) {
        return jsonResponse(
          { error: "Please upload a PNG, JPEG or WebP image." },
          400,
        );
      }

      if (
        typeof rawData !== "string" ||
        rawData.length === 0 ||
        rawData.length > MAX_BASE64_LENGTH ||
        !/^[A-Za-z0-9+/=\s]+$/.test(rawData)
      ) {
        return jsonResponse(
          { error: "Invalid or oversized image payload." },
          400,
        );
      }

      const result = await callGemini(geminiApiKey, [
        { inlineData: { mimeType, data: rawData.replace(/\s+/g, "") } },
        { text: EXTRACTION_PROMPT },
      ]);

      if (result instanceof Response) return result;
      return jsonResponse({ text: result });
    }

    if (action === "generateQuiz") {
      const rawSubject = payload.subject;
      const rawTopic = payload.topic;

      if (typeof rawSubject !== "string" || typeof rawTopic !== "string") {
        return jsonResponse(
          { error: "Subject and topic are required." },
          400,
        );
      }

      const subject = rawSubject.trim();
      const topic = rawTopic.trim();

      if (
        !subject ||
        !topic ||
        subject.length > MAX_TEXT_LENGTH ||
        topic.length > MAX_TEXT_LENGTH
      ) {
        return jsonResponse(
          { error: "Subject and topic must be 1 to 200 characters." },
          400,
        );
      }

      const result = await callGemini(geminiApiKey, [
        { text: buildQuizPrompt(subject, topic) },
      ]);

      if (result instanceof Response) return result;
      return jsonResponse({ text: result });
    }

    return jsonResponse({ error: "Unsupported AI action." }, 400);
  } catch (err) {
    console.error("Unhandled Edge Function error:", err);
    return jsonResponse(
      { error: "Unexpected error in AI service." },
      500,
    );
  }
});
