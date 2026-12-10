/**
 * SyllabusUpload – Image upload → AI extraction → exam dates → generate tasks.
 *
 * Props:
 *   onDone – called after tasks are saved to Supabase
 */
import { useState, useRef, useEffect } from "react";
import { extractTopics, buildTasks } from "../api/ai";
import { addTasks } from "../api/tasks";
import { compressImage } from "../utils/image";
import { getTodayDateString } from "../utils/dates";
import ErrorBanner from "../components/ErrorBanner";
import DatePicker from "../components/DatePicker";

const ALLOWED_TYPES = ["image/png", "image/jpeg", "image/webp"];
const EXAM_PRESETS = [
  { label: "Tomorrow", days: 1 },
  { label: "7 days", days: 7 },
  { label: "14 days", days: 14 },
  { label: "30 days", days: 30 },
];

function normalizeSubjects(rawSubjects) {
  const byName = new Map();
  for (const item of rawSubjects) {
    const name = String(item?.subject || "").trim() || "General";
    const topics = Array.isArray(item?.topics)
      ? item.topics.map((t) => String(t).trim()).filter(Boolean)
      : [];
    if (topics.length === 0) continue;

    const existing = byName.get(name.toLowerCase());
    if (existing) {
      for (const topic of topics) {
        if (!existing.topics.includes(topic)) {
          existing.topics.push(topic);
        }
      }
    } else {
      byName.set(name.toLowerCase(), {
        id: crypto.randomUUID?.() || `${byName.size}-${name}`,
        subject: name,
        topics: [...new Set(topics)],
      });
    }
  }
  return Array.from(byName.values());
}

export default function SyllabusUpload({ onDone }) {
  const todayStr = getTodayDateString();

  // Step: "pick" → "review" → "saving"
  const [step, setStep] = useState("pick");

  // Image pick
  const [preview, setPreview] = useState(null);
  const [file, setFile] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const fileRef = useRef(null);

  // AI extraction result
  const [subjects, setSubjects] = useState([]);
  const [examDates, setExamDates] = useState({});
  const [newTopics, setNewTopics] = useState({});

  // Loading / error
  const [loading, setLoading] = useState(false);
  const [slowNotice, setSlowNotice] = useState(null);
  const [error, setError] = useState(null);
  const extractAbortRef = useRef(null);

  // Revoke preview object URL on change or unmount
  useEffect(() => {
    return () => {
      if (preview) {
        URL.revokeObjectURL(preview);
      }
    };
  }, [preview]);

  useEffect(() => {
    return () => {
      extractAbortRef.current?.abort();
    };
  }, []);

  // ── Pick image ──
  const handleFile = async (picked) => {
    if (!picked) return;
    if (!ALLOWED_TYPES.includes(picked.type)) {
      setError("Please upload a PNG, JPEG or WebP image.");
      return;
    }
    setError(null);

    // Compress
    let compressed;
    try {
      compressed = await compressImage(picked);
    } catch {
      compressed = picked; // fallback to original
    }

    setFile(compressed);
    setPreview(URL.createObjectURL(compressed));
  };

  // ── Extract topics ──
  const handleExtract = async () => {
    if (!file) return;
    extractAbortRef.current?.abort();
    const controller = new AbortController();
    extractAbortRef.current = controller;

    setLoading(true);
    setError(null);
    setSlowNotice(null);
    try {
      const result = await extractTopics(file, {
        signal: controller.signal,
        onSlowRetry: (msg) => setSlowNotice(msg),
      });
      const normalized = normalizeSubjects(result.subjects);
      setSubjects(normalized);
      // Initialize exam dates keyed by stable subject id
      const dates = {};
      normalized.forEach((s) => {
        dates[s.id] = "";
      });
      setExamDates(dates);
      setStep("review");
    } catch (err) {
      if (err?.name !== "AbortError") {
        setError(err.message);
      }
    } finally {
      setSlowNotice(null);
      setLoading(false);
    }
  };

  // ── Edit subjects & topics ──
  const updateSubjectName = (subjectIdx, value) => {
    setSubjects((prev) =>
      prev.map((s, idx) => (idx === subjectIdx ? { ...s, subject: value } : s))
    );
  };

  const updateTopic = (subjectIdx, topicIdx, value) => {
    setSubjects((prev) =>
      prev.map((s, idx) => {
        if (idx !== subjectIdx) return s;
        const topics = [...s.topics];
        topics[topicIdx] = value;
        return { ...s, topics };
      })
    );
  };

  const addTopic = (subjectIdx, subjectId) => {
    const draft = (newTopics[subjectId] || "").trim();
    if (!draft) return;
    setSubjects((prev) =>
      prev.map((s, idx) =>
        idx === subjectIdx ? { ...s, topics: [...s.topics, draft] } : s
      )
    );
    setNewTopics((prev) => ({ ...prev, [subjectId]: "" }));
  };

  const addSubject = () => {
    const id = crypto.randomUUID?.() || `subject-${Date.now()}`;
    setSubjects((prev) => [
      ...prev,
      { id, subject: `Subject ${prev.length + 1}`, topics: ["New Topic"] },
    ]);
    setExamDates((prev) => ({ ...prev, [id]: "" }));
  };

  const removeTopic = (subjectIdx, topicIdx) => {
    setSubjects((prev) => {
      const copy = structuredClone(prev);
      copy[subjectIdx].topics.splice(topicIdx, 1);
      if (copy[subjectIdx].topics.length === 0) {
        copy.splice(subjectIdx, 1);
      }
      return copy;
    });
  };

  // ── Generate & save tasks ──
  const handleGeneratePlan = async () => {
    const cleaned = subjects.map((s) => ({
      ...s,
      subject: s.subject.trim(),
      topics: s.topics.map((t) => t.trim()).filter(Boolean),
    }));

    for (const s of cleaned) {
      if (!s.subject) {
        setError("Please give every subject a name.");
        return;
      }
      if (s.topics.length === 0) {
        setError(`Please add at least one topic for "${s.subject}".`);
        return;
      }
      if (!examDates[s.id]) {
        setError(`Please set an exam date for "${s.subject}".`);
        return;
      }
    }
    setError(null);
    setLoading(true);
    setStep("saving");

    try {
      const input = cleaned.map((s) => ({
        subject: s.subject,
        exam_date: examDates[s.id],
        topics: s.topics,
      }));
      const taskList = buildTasks(input);
      await addTasks(taskList);
      onDone();
    } catch (err) {
      setError(err.message);
      setStep("review");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="w-full px-4 sm:px-6 lg:px-10 py-10 max-w-4xl mx-auto">
      <div className="mb-8">
        <h1 className="font-serif text-3xl text-primary font-bold">
          Upload Syllabus
        </h1>
        <p className="font-body text-sm text-on-surface-variant mt-1">
          Take a photo of your syllabus. AI will extract topics per subject.
        </p>
      </div>

      {/* Error box */}
      <ErrorBanner
        message={error}
        onDismiss={() => setError(null)}
        className="mb-6"
      />

      {/* Step 1: Pick image */}
      {step === "pick" && (
        <div className="bg-surface-container-lowest rounded-xl border border-outline-variant shadow-sm p-6 sm:p-8">
          {!preview ? (
            <div
              role="button"
              tabIndex={0}
              aria-label="Choose a syllabus image"
              onClick={() => fileRef.current?.click()}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  fileRef.current?.click();
                }
              }}
              onDragEnter={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setIsDragging(true);
              }}
              onDragOver={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setIsDragging(true);
              }}
              onDragLeave={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (!e.currentTarget.contains(e.relatedTarget)) {
                  setIsDragging(false);
                }
              }}
              onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setIsDragging(false);
                const dropped = e.dataTransfer?.files?.[0];
                if (dropped) handleFile(dropped);
              }}
              className={`group cursor-pointer p-10 rounded-lg border-2 border-dashed transition-all flex flex-col items-center justify-center text-center ${
                isDragging
                  ? "border-secondary bg-secondary-fixed/15"
                  : "bg-surface-container-low border-outline-variant hover:border-secondary"
              }`}
            >
              <div className="w-14 h-14 rounded-full bg-surface-container-lowest shadow-sm flex items-center justify-center mb-4 text-secondary">
                <span className="material-symbols-outlined text-3xl">upload_file</span>
              </div>
              <p className="font-serif text-lg text-primary font-semibold mb-1">
                Choose a syllabus image
              </p>
              <p className="font-body text-sm text-on-surface-variant mb-3">
                PNG, JPEG, or WebP — click or drag to upload
              </p>
              <span className="px-3 py-1 bg-surface-container text-on-surface-variant font-label text-xs rounded uppercase">
                PNG · JPEG · WebP
              </span>
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => handleFile(e.target.files?.[0])}
                className="hidden"
              />
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              <div className="relative rounded-lg overflow-hidden border border-outline-variant bg-surface-container-low">
                <img
                  src={preview}
                  alt="Syllabus preview"
                  className="w-full max-h-80 object-contain"
                />
                <button
                  type="button"
                  onClick={() => {
                    setPreview(null);
                    setFile(null);
                  }}
                  aria-label="Remove selected image"
                  className="absolute top-2 right-2 p-1.5 bg-surface-container-lowest/80 rounded-lg text-on-surface-variant hover:text-error cursor-pointer"
                >
                  <span className="material-symbols-outlined text-lg">close</span>
                </button>
              </div>
              <button
                type="button"
                onClick={handleExtract}
                disabled={loading}
                className="w-full py-3.5 bg-primary text-on-primary rounded-lg font-label text-xs uppercase tracking-wider font-semibold hover:bg-primary-container transition-colors shadow-sm disabled:opacity-60 cursor-pointer flex items-center justify-center gap-2"
              >
                {loading ? (
                  <>
                    <span className="material-symbols-outlined text-base animate-spin">
                      progress_activity
                    </span>
                    Extracting topics…
                  </>
                ) : (
                  <>
                    Extract Topics with AI
                    <span className="material-symbols-outlined text-sm">auto_awesome</span>
                  </>
                )}
              </button>
              {loading && slowNotice && (
                <p className="text-center font-body text-xs text-secondary animate-card-enter">
                  {slowNotice}
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {/* Step 2: Review subjects & set exam dates */}
      {step === "review" && (
        <div className="flex flex-col gap-6">
          {subjects.length === 0 ? (
            <div className="bg-surface-container-lowest rounded-xl border border-outline-variant p-8 text-center">
              <p className="font-body text-sm text-on-surface-variant">
                No subjects found. Try a different image.
              </p>
              <button
                type="button"
                onClick={() => setStep("pick")}
                className="mt-4 px-4 py-2 bg-primary text-on-primary font-label text-xs uppercase rounded-lg cursor-pointer"
              >
                Upload another image
              </button>
            </div>
          ) : (
            <>
              {subjects.map((s, si) => (
                <div
                  key={s.id}
                  className="bg-surface-container-lowest rounded-xl border border-outline-variant shadow-sm p-5"
                >
                  <div className="flex items-center justify-between gap-3 mb-3">
                    <input
                      type="text"
                      value={s.subject}
                      onChange={(e) => updateSubjectName(si, e.target.value)}
                      aria-label="Subject name"
                      placeholder="Subject name"
                      className="flex-1 font-serif text-lg text-primary font-semibold bg-transparent border-b border-outline-variant/60 focus:border-secondary focus:outline-none pb-0.5"
                    />
                    <span className="font-label text-xs text-on-surface-variant shrink-0">
                      {s.topics.length} {s.topics.length === 1 ? "topic" : "topics"}
                    </span>
                  </div>

                  {/* Topics (editable) */}
                  <div className="flex flex-wrap gap-2 mb-3">
                    {s.topics.map((topic, ti) => (
                      <div
                        key={ti}
                        className="flex items-center gap-1.5 px-2.5 py-1 bg-surface-container rounded-lg border border-outline-variant/60 focus-within:border-secondary"
                      >
                        <input
                          type="text"
                          value={topic}
                          onChange={(e) => updateTopic(si, ti, e.target.value)}
                          aria-label={`Topic ${ti + 1}`}
                          size={Math.max(10, Math.min(36, topic.length + 1))}
                          className="bg-transparent font-body text-sm text-on-surface focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => removeTopic(si, ti)}
                          aria-label={`Remove ${topic || "topic"}`}
                          className="text-on-surface-variant hover:text-error cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-sm">close</span>
                        </button>
                      </div>
                    ))}
                  </div>

                  {/* Add topic */}
                  <div className="flex items-center gap-2 mb-4">
                    <input
                      type="text"
                      value={newTopics[s.id] || ""}
                      onChange={(e) =>
                        setNewTopics((prev) => ({
                          ...prev,
                          [s.id]: e.target.value,
                        }))
                      }
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addTopic(si, s.id);
                        }
                      }}
                      placeholder="Add another topic…"
                      className="flex-1 max-w-xs bg-surface-container-low px-3 py-1.5 text-sm font-body text-on-surface rounded-lg border border-outline-variant focus:border-secondary focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => addTopic(si, s.id)}
                      className="px-3 py-1.5 bg-surface-container border border-outline-variant rounded-lg font-label text-xs font-semibold text-primary hover:bg-surface-container-high cursor-pointer"
                    >
                      + Add
                    </button>
                  </div>

                  {/* Exam date */}
                  <div className="flex flex-wrap items-center gap-3">
                    <label
                      htmlFor={`exam-date-${s.id}`}
                      className="font-label text-xs uppercase tracking-wider text-on-surface font-semibold shrink-0"
                    >
                      Exam date
                    </label>
                    <DatePicker
                      id={`exam-date-${s.id}`}
                      value={examDates[s.id] || ""}
                      minDate={todayStr}
                      placeholder="Select exam deadline…"
                      presets={EXAM_PRESETS}
                      onChange={(val) =>
                        setExamDates({ ...examDates, [s.id]: val })
                      }
                      className="flex-1 min-w-[220px] max-w-xs"
                    />
                  </div>
                </div>
              ))}

              <button
                type="button"
                onClick={addSubject}
                className="self-start px-4 py-2 border border-dashed border-outline-variant hover:border-secondary rounded-lg font-label text-xs font-semibold text-primary hover:text-secondary cursor-pointer transition-colors flex items-center gap-1.5"
              >
                <span className="material-symbols-outlined text-base">add</span>
                Add Subject
              </button>

              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setStep("pick")}
                  className="px-4 py-3 border border-outline-variant rounded-lg font-label text-xs uppercase text-on-surface-variant cursor-pointer"
                >
                  ← Back
                </button>
                <button
                  type="button"
                  onClick={handleGeneratePlan}
                  disabled={loading}
                  className="flex-1 py-3 bg-primary text-on-primary rounded-lg font-label text-xs uppercase tracking-wider font-semibold hover:bg-primary-container shadow-sm disabled:opacity-60 cursor-pointer flex items-center justify-center gap-2"
                >
                  {loading ? (
                    <>
                      <span className="material-symbols-outlined text-base animate-spin">
                        progress_activity
                      </span>
                      Saving tasks…
                    </>
                  ) : (
                    <>
                      Generate Study Plan
                      <span className="material-symbols-outlined text-sm">arrow_forward</span>
                    </>
                  )}
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* Step 3: Saving feedback */}
      {step === "saving" && loading && (
        <div className="flex flex-col items-center justify-center py-16 gap-3">
          <span className="material-symbols-outlined text-4xl text-secondary animate-spin">
            progress_activity
          </span>
          <span className="font-label text-sm text-on-surface-variant">
            Building your study plan…
          </span>
        </div>
      )}
    </div>
  );
}
