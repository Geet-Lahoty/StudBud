/**
 * StudyKanban – Board view with three columns (To Do / In Progress / Done).
 *
 * Props:
 *   tasks        – array of task objects from Supabase
 *   refreshTasks – callback to reload tasks
 *   onNavigate   – navigate to another view
 */
import { useState, useMemo, useEffect, useRef, lazy, Suspense } from "react";
import { createPortal } from "react-dom";
import { updateTaskStatus, deleteTask, deleteAllTasks } from "../api/tasks";
import {
  prefetchQuizForTask,
  getCachedQuiz,
  clearTaskQuizCache,
  clearAllQuizCache,
} from "../api/quizCache";
import { subjectColor } from "../utils/subjects";
import ErrorBanner from "../components/ErrorBanner";

const QuizModal = lazy(() => import("../components/QuizModal"));
const TaskFormModal = lazy(() => import("../components/TaskFormModal"));

function ConfirmDeleteAllModal({ count, deleting, onCancel, onConfirm }) {
  const cancelBtnRef = useRef(null);

  useEffect(() => {
    const previousFocus = document.activeElement;
    cancelBtnRef.current?.focus();
    return () => {
      if (previousFocus instanceof HTMLElement) {
        previousFocus.focus();
      }
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === "Escape" && !deleting) {
        onCancel();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [deleting, onCancel]);

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-primary/40 backdrop-blur-sm animate-modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget && !deleting) onCancel();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-all-title"
        className="relative w-full max-w-md bg-surface-container-lowest border border-outline-variant rounded-2xl shadow-2xl overflow-hidden animate-modal-panel p-6"
      >
        <div className="flex items-start gap-3 mb-4">
          <div className="w-10 h-10 rounded-lg bg-[#F6E2E0] text-[#7D2E2A] dark:bg-[#3D2020] dark:text-[#E8B4B0] flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-xl">delete_sweep</span>
          </div>
          <div>
            <h2
              id="delete-all-title"
              className="font-serif text-lg text-primary font-semibold leading-tight"
            >
              Delete all tasks?
            </h2>
            <p className="font-body text-sm text-on-surface-variant mt-1 leading-relaxed">
              This will permanently remove all {count}{" "}
              {count === 1 ? "task" : "tasks"} and their quiz attempt history.
              This action cannot be undone.
            </p>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2.5 pt-2">
          <button
            ref={cancelBtnRef}
            type="button"
            onClick={onCancel}
            disabled={deleting}
            className="px-4 py-2 border border-outline-variant rounded-lg font-label text-xs uppercase tracking-wider font-semibold text-on-surface-variant hover:text-primary hover:bg-surface-container cursor-pointer disabled:opacity-60"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={deleting}
            className="px-4 py-2 rounded-lg font-label text-xs uppercase tracking-wider font-semibold bg-[#7D2E2A] text-white dark:bg-[#B8544E] dark:text-white hover:opacity-90 cursor-pointer disabled:opacity-60"
          >
            {deleting ? "Deleting…" : "Delete All"}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

// Urgency badge from exam_date
function urgencyBadge(examDate) {
  if (!examDate) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const exam = new Date(examDate + "T00:00:00");
  const days = Math.ceil((exam - today) / (1000 * 60 * 60 * 24));

  if (days < 0) return { label: "Exam passed", cls: "bg-error text-on-error" };
  if (days === 0) return { label: "Exam today", cls: "bg-error text-on-error" };
  if (days === 1) return { label: "Tomorrow", cls: "bg-error text-on-error" };
  if (days === 2) return { label: "2d left", cls: "bg-error text-on-error" };
  if (days <= 7) return { label: `${days}d left`, cls: "bg-amber-500 dark:bg-amber-600 text-white" };
  return { label: `${days}d left`, cls: "bg-tertiary-fixed text-on-tertiary-fixed" };
}

function Column({ title, count, dotColor, items, renderCard }) {
  return (
    <div className="flex flex-col bg-surface-container-low rounded-2xl p-4 xl:p-5 shadow-sm border border-outline-variant/80 max-h-[65vh] lg:max-h-[calc(100vh-11.5rem)]">
      <div className="flex items-center gap-2 pb-3 mb-2 border-b border-outline-variant/40 shrink-0">
        <span className={`w-3 h-3 rounded-full ${dotColor}`} />
        <h2 className="font-serif text-lg text-primary font-semibold">{title}</h2>
        <span className="px-2 py-0.5 rounded-full font-label text-xs bg-surface-container-highest text-on-surface-variant font-medium">
          {count}
        </span>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto column-scroll flex flex-col gap-3 pt-1 pb-3 pr-1">
        {items.length === 0 && (
          <p className="font-body text-xs text-on-surface-variant text-center py-6">
            No tasks
          </p>
        )}
        {items.map(renderCard)}
      </div>
    </div>
  );
}

function TaskCard({
  task,
  taskAttempts,
  actionLoading,
  menuOpen,
  confirmDeleteId,
  onToggleMenu,
  onStart,
  onMoveBack,
  onTakeQuiz,
  onEdit,
  onRequestDelete,
  onCancelDelete,
  onConfirmDelete,
}) {
  const isDone = task.status === "done";
  const isInProgress = task.status === "in_progress";
  const isBusy = actionLoading === task.id;
  const urgency = !isDone ? urgencyBadge(task.exam_date) : null;

  return (
    <article
      className={`group relative bg-surface-container-lowest p-3.5 rounded-xl border border-outline-variant/60 card-hover animate-card-enter ${isInProgress ? "shadow-md" : "shadow-xs"
        } ${menuOpen ? "z-20" : ""}`}
    >
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <span className={`px-2 py-0.5 rounded font-label text-[11px] font-semibold truncate ${subjectColor(task.subject)}`}>
          {task.subject}
        </span>

        <div className="flex items-center gap-1.5 shrink-0">
          {isDone && task.quiz_score != null && (
            <span className="px-1.5 py-0.5 rounded font-label text-[10px] font-bold bg-tertiary-fixed text-on-tertiary-fixed">
              Score: {task.quiz_score}/5
            </span>
          )}
          {urgency && (
            <span className={`px-1.5 py-0.5 rounded font-label text-[10px] font-bold ${urgency.cls}`}>
              {urgency.label}
            </span>
          )}

          {/* Three-dot menu */}
          <div className="relative" data-card-menu>
            <button
              type="button"
              onClick={() => onToggleMenu(task.id)}
              aria-label={`Actions for ${task.title}`}
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              className="p-0.5 -mr-1 rounded-md text-on-surface-variant hover:text-primary hover:bg-surface-container transition-colors cursor-pointer flex items-center justify-center"
            >
              <span className="material-symbols-outlined text-lg leading-none">
                more_vert
              </span>
            </button>

            {menuOpen && (
              <div
                role="menu"
                className="absolute right-0 top-full mt-1 w-40 bg-surface-container-lowest border border-outline-variant rounded-xl shadow-lg py-1 z-30 animate-card-enter"
              >
                {confirmDeleteId === task.id ? (
                  <div className="px-3 py-2 flex flex-col gap-2">
                    <span className="font-label text-[11px] text-error font-semibold">
                      Delete this task?
                    </span>
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={onCancelDelete}
                        disabled={isBusy}
                        className="px-2 py-1 rounded font-label text-[11px] text-on-surface-variant hover:text-primary cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => onConfirmDelete(task)}
                        disabled={isBusy}
                        className="px-2 py-1 rounded bg-error text-on-error font-label text-[11px] font-semibold cursor-pointer disabled:opacity-60"
                      >
                        {isBusy ? "Deleting…" : "Delete"}
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => onEdit(task)}
                      className="w-full px-3 py-1.5 text-left font-label text-xs text-on-surface hover:bg-surface-container flex items-center gap-2 cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-sm text-on-surface-variant">
                        edit
                      </span>
                      Edit
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => onRequestDelete(task.id)}
                      className="w-full px-3 py-1.5 text-left font-label text-xs text-error hover:bg-error-container/30 flex items-center gap-2 cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-sm">
                        delete
                      </span>
                      Delete
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      <h3
        className={`font-serif text-sm text-primary mb-1 leading-snug ${isInProgress ? "font-semibold" : "font-medium"
          }`}
      >
        {task.title}
      </h3>

      <div className="flex items-center flex-wrap gap-2 text-on-surface-variant font-body text-xs">
        {task.study_date && <span>{task.study_date}</span>}
        {task.type !== "study" && (
          <span className="px-1.5 py-0.5 rounded bg-surface-container font-label text-[10px] uppercase">
            {task.type}
          </span>
        )}
        {taskAttempts.length > 0 && (
          <span className="px-1.5 py-0.5 rounded bg-surface-container font-label text-[10px] text-on-surface-variant">
            {taskAttempts.length} {taskAttempts.length === 1 ? "attempt" : "attempts"}
          </span>
        )}
      </div>

      {/* Hover-revealed primary action */}
      <div className={`card-reveal ${isBusy ? "card-reveal-open" : ""}`}>
        <div>
          {task.status === "todo" && (
            <button
              type="button"
              onClick={() => onStart(task)}
              disabled={isBusy}
              className="w-full py-2 bg-primary text-on-primary rounded-lg font-label text-xs uppercase font-semibold cursor-pointer disabled:opacity-60 flex items-center justify-center gap-1 btn-press"
            >
              {isBusy ? "Starting…" : "Start"}
              <span className="material-symbols-outlined text-sm">arrow_forward</span>
            </button>
          )}

          {isInProgress && (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => onMoveBack(task)}
                disabled={isBusy}
                title="Move back to To Do"
                aria-label="Move back to To Do"
                className="px-2.5 py-2 border border-outline-variant rounded-lg text-on-surface-variant hover:text-primary hover:bg-surface-container transition-colors cursor-pointer disabled:opacity-60 flex items-center justify-center"
              >
                <span className="material-symbols-outlined text-base">undo</span>
              </button>
              <button
                type="button"
                onClick={() => onTakeQuiz(task)}
                disabled={isBusy}
                className="flex-1 py-2 bg-secondary text-on-secondary rounded-lg font-label text-xs uppercase font-semibold cursor-pointer flex items-center justify-center gap-1 btn-press disabled:opacity-60"
              >
                <span className="material-symbols-outlined text-sm">school</span>
                Take quiz to finish
              </button>
            </div>
          )}

          {isDone && (
            <button
              type="button"
              onClick={() => onTakeQuiz(task)}
              className="w-full py-1.5 border border-outline-variant/80 text-on-surface-variant hover:text-primary hover:bg-surface-container rounded-lg font-label text-[11px] uppercase font-semibold cursor-pointer flex items-center justify-center gap-1 transition-colors"
            >
              <span className="material-symbols-outlined text-sm">refresh</span>
              Practice / Review Quiz
            </button>
          )}
        </div>
      </div>
    </article>
  );
}

export default function StudyKanban({
  tasks = [],
  attempts = [],
  loading = false,
  refreshTasks,
  onNavigate,
}) {
  const [filter, setFilter] = useState("all");
  const [quizTask, setQuizTask] = useState(null);
  const [formState, setFormState] = useState({ open: false, task: null });
  const [openMenuId, setOpenMenuId] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [confirmDeleteAll, setConfirmDeleteAll] = useState(false);
  const [deletingAll, setDeletingAll] = useState(false);
  const [actionLoading, setActionLoading] = useState(null); // task id being acted on
  const [localError, setLocalError] = useState(null);

  // Close open three-dot menu on outside click or Escape
  useEffect(() => {
    if (!openMenuId) return;
    const handleClick = (e) => {
      if (!e.target.closest("[data-card-menu]")) {
        setOpenMenuId(null);
        setConfirmDeleteId(null);
      }
    };
    const handleKey = (e) => {
      if (e.key === "Escape") {
        setOpenMenuId(null);
        setConfirmDeleteId(null);
      }
    };
    document.addEventListener("mousedown", handleClick);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleClick);
      document.removeEventListener("keydown", handleKey);
    };
  }, [openMenuId]);

  const attemptsByTask = useMemo(() => {
    const map = {};
    for (const a of attempts) {
      if (!map[a.task_id]) map[a.task_id] = [];
      map[a.task_id].push(a);
    }
    return map;
  }, [attempts]);

  // Split tasks by status
  const allSubjects = [...new Set(tasks.map((t) => t.subject).filter(Boolean))];
  const filtered = filter === "all" ? tasks : tasks.filter((t) => t.subject === filter);
  const todo = filtered.filter((t) => t.status === "todo");
  const inProgress = filtered.filter((t) => t.status === "in_progress");
  const done = filtered.filter((t) => t.status === "done");

  const handleStatusChange = async (task, nextStatus) => {
    try {
      setLocalError(null);
      setActionLoading(task.id);
      await updateTaskStatus(task.id, nextStatus);
      await refreshTasks();

      // Background-prefetch quiz quietly when moving from To Do → In Progress
      if (nextStatus === "in_progress" && !getCachedQuiz(task)) {
        prefetchQuizForTask(task).then((quiz) => {
          if (quiz) refreshTasks();
        });
      }
    } catch (err) {
      setLocalError(err.message || "Failed to update task status. Please try again.");
    } finally {
      setActionLoading(null);
    }
  };

  const handleConfirmDelete = async (task) => {
    try {
      setLocalError(null);
      setActionLoading(task.id);
      await deleteTask(task.id);
      clearTaskQuizCache(task.id);
      setConfirmDeleteId(null);
      setOpenMenuId(null);
      await refreshTasks();
    } catch (err) {
      setLocalError(err.message || "Failed to delete task. Please try again.");
    } finally {
      setActionLoading(null);
    }
  };

  const handleConfirmDeleteAll = async () => {
    try {
      setLocalError(null);
      setDeletingAll(true);
      await deleteAllTasks();
      clearAllQuizCache();
      setConfirmDeleteAll(false);
      setFilter("all");
      await refreshTasks();
    } catch (err) {
      setLocalError(err.message || "Failed to delete all tasks. Please try again.");
      setConfirmDeleteAll(false);
    } finally {
      setDeletingAll(false);
    }
  };

  const handleQuizPass = async () => {
    setQuizTask(null);
    await refreshTasks();
  };

  // Loading state (avoid flashing empty state before initial fetch finishes)
  if (loading && tasks.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-24 px-4 gap-3">
        <span className="material-symbols-outlined text-4xl text-secondary animate-spin">
          progress_activity
        </span>
        <span className="font-label text-sm text-on-surface-variant">
          Loading tasks…
        </span>
      </div>
    );
  }

  // Empty state
  if (tasks.length === 0) {
    return (
      <>
        <div className="flex flex-col items-center justify-center py-24 px-4 text-center">
          <span className="material-symbols-outlined text-6xl text-outline-variant mb-4">
            view_kanban
          </span>
          <h2 className="font-serif text-2xl text-primary font-semibold mb-2">
            No tasks yet
          </h2>
          <p className="font-body text-sm text-on-surface-variant max-w-sm mb-6">
            Upload a syllabus image to generate your study plan, or add a task manually.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate("upload")}
              className="px-6 py-3 bg-primary text-on-primary rounded-lg font-label text-xs uppercase tracking-wider font-semibold cursor-pointer shadow-sm"
            >
              Upload Syllabus
            </button>
            <button
              type="button"
              onClick={() => setFormState({ open: true, task: null })}
              className="px-6 py-3 border border-outline-variant text-primary rounded-lg font-label text-xs uppercase tracking-wider font-semibold cursor-pointer hover:bg-surface-container-low"
            >
              + Add Task
            </button>
          </div>
        </div>
        {formState.open && (
          <Suspense fallback={null}>
            <TaskFormModal
              task={formState.task}
              existingSubjects={allSubjects}
              onClose={() => setFormState({ open: false, task: null })}
              onSaved={async () => {
                setFormState({ open: false, task: null });
                await refreshTasks();
              }}
            />
          </Suspense>
        )}
      </>
    );
  }

  const renderCard = (task) => (
    <TaskCard
      key={task.id}
      task={task}
      taskAttempts={attemptsByTask[task.id] || []}
      actionLoading={actionLoading}
      menuOpen={openMenuId === task.id}
      confirmDeleteId={confirmDeleteId}
      onToggleMenu={(id) => {
        setConfirmDeleteId(null);
        setOpenMenuId((prev) => (prev === id ? null : id));
      }}
      onStart={(t) => handleStatusChange(t, "in_progress")}
      onMoveBack={(t) => handleStatusChange(t, "todo")}
      onTakeQuiz={setQuizTask}
      onEdit={(t) => {
        setOpenMenuId(null);
        setConfirmDeleteId(null);
        setFormState({ open: true, task: t });
      }}
      onRequestDelete={setConfirmDeleteId}
      onCancelDelete={() => setConfirmDeleteId(null)}
      onConfirmDelete={handleConfirmDelete}
    />
  );

  return (
    <div className="w-full px-4 sm:px-6 lg:px-10 py-6 max-w-7xl mx-auto">
      <ErrorBanner
        message={localError}
        onDismiss={() => setLocalError(null)}
        className="mb-4"
      />

      {/* Subject filter + Add Task */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-2">
        <div className="flex items-center gap-2 overflow-x-auto">
          <button
            type="button"
            onClick={() => setFilter("all")}
            className={`px-3 py-1 rounded-full font-label text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${filter === "all"
              ? "bg-primary text-on-primary"
              : "bg-surface-container text-on-surface-variant hover:text-on-surface"
              }`}
          >
            All ({tasks.length})
          </button>
          {allSubjects.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setFilter(s)}
              className={`px-3 py-1 rounded-full font-label text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${filter === s
                ? "bg-primary text-on-primary"
                : "bg-surface-container text-on-surface-variant hover:text-on-surface"
                }`}
            >
              {s}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setConfirmDeleteAll(true)}
            className="px-3 py-1.5 border border-outline-variant rounded-lg font-label text-xs uppercase tracking-wider font-semibold text-on-surface-variant hover:text-error hover:border-error/40 hover:bg-error-container/25 cursor-pointer transition-colors flex items-center gap-1"
          >
            <span className="material-symbols-outlined text-sm">delete_sweep</span>
            Delete All
          </button>
          <button
            type="button"
            onClick={() => setFormState({ open: true, task: null })}
            className="px-3.5 py-1.5 bg-primary text-on-primary rounded-lg font-label text-xs uppercase tracking-wider font-semibold cursor-pointer hover:bg-primary-container transition-colors flex items-center gap-1"
          >
            <span className="material-symbols-outlined text-sm">add</span>
            Add Task
          </button>
        </div>
      </div>

      {/* Three columns */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        <Column
          title="To Do"
          count={todo.length}
          dotColor="bg-outline-variant"
          items={todo}
          renderCard={renderCard}
        />

        <Column
          title="In Progress"
          count={inProgress.length}
          dotColor="bg-secondary"
          items={inProgress}
          renderCard={renderCard}
        />

        <Column
          title="Done"
          count={done.length}
          dotColor="bg-on-tertiary-container"
          items={done}
          renderCard={renderCard}
        />
      </div>

      {/* Quiz modal */}
      {quizTask && (
        <Suspense fallback={null}>
          <QuizModal
            task={quizTask}
            attempts={attemptsByTask[quizTask.id] || []}
            onClose={() => {
              setQuizTask(null);
              refreshTasks();
            }}
            onPass={handleQuizPass}
          />
        </Suspense>
      )}

      {/* Create / Edit task modal */}
      {formState.open && (
        <Suspense fallback={null}>
          <TaskFormModal
            task={formState.task}
            existingSubjects={allSubjects}
            onClose={() => setFormState({ open: false, task: null })}
            onSaved={async () => {
              setFormState({ open: false, task: null });
              await refreshTasks();
            }}
          />
        </Suspense>
      )}
      {/* Confirm Delete All modal */}
      {confirmDeleteAll && (
        <ConfirmDeleteAllModal
          count={tasks.length}
          deleting={deletingAll}
          onCancel={() => setConfirmDeleteAll(false)}
          onConfirm={handleConfirmDeleteAll}
        />
      )}
    </div>
  );
}
