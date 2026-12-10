import { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { createTask, updateTask } from "../api/tasks";
import { clearTaskQuizCache } from "../api/quizCache";
import DatePicker from "./DatePicker";

const STUDY_PRESETS = [
  { label: "Today", days: 0 },
  { label: "Tomorrow", days: 1 },
  { label: "3 days", days: 3 },
  { label: "7 days", days: 7 },
];

const EXAM_PRESETS = [
  { label: "7 days", days: 7 },
  { label: "14 days", days: 14 },
  { label: "30 days", days: 30 },
  { label: "60 days", days: 60 },
];

export default function TaskFormModal({
  task = null,
  existingSubjects = [],
  onClose,
  onSaved,
}) {
  const isEdit = Boolean(task);

  const [title, setTitle] = useState(task?.title || "");
  const [subject, setSubject] = useState(task?.subject || "");
  const [type, setType] = useState(task?.type || "study");
  const [studyDate, setStudyDate] = useState(task?.study_date || "");
  const [examDate, setExamDate] = useState(task?.exam_date || "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const titleInputRef = useRef(null);

  useEffect(() => {
    const previousFocus = document.activeElement;
    titleInputRef.current?.focus();
    return () => {
      if (previousFocus instanceof HTMLElement) {
        previousFocus.focus();
      }
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === "Escape" && !saving) {
        onClose();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [saving, onClose]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    const trimmedSubject = subject.trim() || "General";

    if (!trimmedTitle) {
      setError("Please enter a task title.");
      return;
    }

    setSaving(true);
    setError(null);

    const payload = {
      title: trimmedTitle,
      subject: trimmedSubject,
      type,
      study_date: studyDate || null,
      exam_date: examDate || null,
    };

    try {
      if (isEdit) {
        if (trimmedTitle !== task.title || trimmedSubject !== task.subject) {
          clearTaskQuizCache(task.id);
        }
        await updateTask(task.id, payload);
      } else {
        await createTask({ ...payload, status: "todo" });
      }
      await onSaved();
    } catch (err) {
      setError(err.message || "Could not save task. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-primary/40 backdrop-blur-sm animate-modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="task-modal-title"
        className="relative w-full max-w-lg bg-surface-container-lowest border border-outline-variant rounded-2xl shadow-2xl overflow-hidden animate-modal-panel"
      >
        <div className="px-6 py-4 bg-surface-container-low border-b border-outline-variant flex items-center justify-between">
          <h2
            id="task-modal-title"
            className="font-serif text-lg text-primary font-semibold"
          >
            {isEdit ? "Edit Task" : "Add Study Task"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Close modal"
            className="p-1.5 text-on-surface-variant hover:text-primary rounded-lg transition-colors cursor-pointer"
          >
            <span className="material-symbols-outlined text-xl">close</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 flex flex-col gap-4">
          {error && (
            <div className="p-3 rounded-lg bg-error-container text-on-error-container text-xs flex items-center gap-2">
              <span className="material-symbols-outlined text-sm">error</span>
              <span>{error}</span>
            </div>
          )}

          <div>
            <label
              htmlFor="task-title"
              className="block font-label text-xs uppercase tracking-wider text-on-surface font-semibold mb-1.5"
            >
              Topic / Title
            </label>
            <input
              ref={titleInputRef}
              id="task-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Dynamic Programming"
              className="w-full bg-surface-container-low border border-outline-variant text-on-surface px-3.5 py-2 rounded-lg text-sm font-body focus:border-secondary focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="task-subject"
                className="block font-label text-xs uppercase tracking-wider text-on-surface font-semibold mb-1.5"
              >
                Subject
              </label>
              <input
                id="task-subject"
                type="text"
                list="subject-suggestions"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="e.g., Algorithms"
                className="w-full bg-surface-container-low border border-outline-variant text-on-surface px-3.5 py-2 rounded-lg text-sm font-body focus:border-secondary focus:outline-none"
              />
              <datalist id="subject-suggestions">
                {existingSubjects.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </div>

            <div>
              <label
                htmlFor="task-type"
                className="block font-label text-xs uppercase tracking-wider text-on-surface font-semibold mb-1.5"
              >
                Type
              </label>
              <select
                id="task-type"
                value={type}
                onChange={(e) => setType(e.target.value)}
                className="w-full bg-surface-container-low border border-outline-variant text-on-surface px-3.5 py-2 rounded-lg text-sm font-body focus:border-secondary focus:outline-none"
              >
                <option value="study">Study</option>
                <option value="revision">Revision</option>
                <option value="exam">Exam</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="task-study-date"
                className="block font-label text-xs uppercase tracking-wider text-on-surface font-semibold mb-1.5"
              >
                Planned study date
              </label>
              <DatePicker
                id="task-study-date"
                value={studyDate}
                onChange={setStudyDate}
                placeholder="Select study date…"
                presets={STUDY_PRESETS}
                allowClear
              />
            </div>

            <div>
              <label
                htmlFor="task-exam-date"
                className="block font-label text-xs uppercase tracking-wider text-on-surface font-semibold mb-1.5"
              >
                Exam date
              </label>
              <DatePicker
                id="task-exam-date"
                value={examDate}
                onChange={setExamDate}
                placeholder="Select exam date…"
                presets={EXAM_PRESETS}
                allowClear
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="px-4 py-2 border border-outline-variant rounded-lg font-label text-xs uppercase text-on-surface-variant hover:text-on-surface cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 bg-primary text-on-primary rounded-lg font-label text-xs uppercase font-semibold hover:bg-primary-container cursor-pointer disabled:opacity-60"
            >
              {saving ? "Saving…" : isEdit ? "Save Changes" : "Add Task"}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
