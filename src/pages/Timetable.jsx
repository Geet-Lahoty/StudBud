/**
 * Timetable – Computed from loaded tasks with local date math.
 *
 * Props:
 *   tasks      – array of task objects from Supabase
 *   onNavigate – function to switch views (e.g. "board", "upload")
 */
import { useState, useEffect, useMemo } from "react";
import { subjectColor } from "../utils/subjects";
import {
  getTodayDateString,
  getUpcomingDateStrings,
  formatDateDisplay,
} from "../utils/dates";

function UpcomingTaskCard({ task }) {
  return (
    <div
      className={`p-3.5 rounded-xl border ${
        task.status === "done"
          ? "bg-emerald-50/40 border-emerald-200/80"
          : "bg-surface-container-low border-outline-variant/60"
      }`}
    >
      <div className="flex items-center justify-between mb-1.5">
        <span
          className={`px-2 py-0.5 rounded font-label text-[10px] font-semibold ${subjectColor(
            task.subject
          )}`}
        >
          {task.subject}
        </span>
        <div className="flex items-center gap-1.5">
          {task.status === "done" && (
            <span className="px-1.5 py-0.5 rounded font-label text-[9px] font-bold bg-emerald-100 text-emerald-800">
              Done
            </span>
          )}
          <span className="font-label text-[10px] uppercase text-on-surface-variant">
            {task.type}
          </span>
        </div>
      </div>
      <h4
        className={`font-serif text-xs font-medium line-clamp-2 ${
          task.status === "done"
            ? "text-on-surface-variant line-through"
            : "text-primary"
        }`}
      >
        {task.title}
      </h4>
    </div>
  );
}

export default function Timetable({ tasks = [], loading = false, onNavigate }) {
  const [todayStr, setTodayStr] = useState(getTodayDateString);
  const [showAllUpcoming, setShowAllUpcoming] = useState(false);

  useEffect(() => {
    const syncDate = () => {
      const next = getTodayDateString();
      setTodayStr((prev) => (prev === next ? prev : next));
    };
    const handleVisibility = () => {
      if (document.visibilityState === "visible") syncDate();
    };
    window.addEventListener("focus", syncDate);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.removeEventListener("focus", syncDate);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, []);

  const upcomingDateStrings = useMemo(
    () => getUpcomingDateStrings(todayStr),
    [todayStr]
  );

  // Filter tasks into categories
  const dueToday = useMemo(
    () => tasks.filter((t) => t.study_date === todayStr),
    [tasks, todayStr]
  );

  const doneToday = useMemo(
    () => tasks.filter((t) => t.study_date === todayStr && t.status === "done"),
    [tasks, todayStr]
  );

  const behindSchedule = useMemo(
    () =>
      tasks.filter(
        (t) => t.study_date && t.study_date < todayStr && t.status !== "done"
      ),
    [tasks, todayStr]
  );

  const totalTasks = tasks.length;
  const totalDone = useMemo(
    () => tasks.filter((t) => t.status === "done").length,
    [tasks]
  );
  const completionPercentage =
    totalTasks > 0 ? Math.round((totalDone / totalTasks) * 100) : 0;

  // Subject summary (exam countdown + completion)
  const subjectSummaries = useMemo(() => {
    const map = new Map();
    const [y, m, d] = todayStr.split("-").map(Number);
    const todayDate = new Date(y, m - 1, d);

    for (const t of tasks) {
      const subj = t.subject || "General";
      if (!map.has(subj)) {
        map.set(subj, {
          subject: subj,
          total: 0,
          done: 0,
          examDate: null,
        });
      }
      const entry = map.get(subj);
      entry.total += 1;
      if (t.status === "done") entry.done += 1;
      if (t.exam_date && (!entry.examDate || t.exam_date < entry.examDate)) {
        entry.examDate = t.exam_date;
      }
    }

    return Array.from(map.values())
      .map((entry) => {
        let daysLeft = null;
        if (entry.examDate) {
          const exam = new Date(entry.examDate + "T00:00:00");
          daysLeft = Math.ceil((exam - todayDate) / (1000 * 60 * 60 * 24));
        }
        return { ...entry, daysLeft };
      })
      .sort((a, b) => {
        if (a.examDate && b.examDate) return a.examDate.localeCompare(b.examDate);
        if (a.examDate) return -1;
        if (b.examDate) return 1;
        return a.subject.localeCompare(b.subject);
      });
  }, [tasks, todayStr]);

  // Group upcoming tasks by date (next 7 days vs beyond 7 days)
  const upcomingGrouped = useMemo(() => {
    const groups = {};
    for (const dStr of upcomingDateStrings) {
      groups[dStr] = [];
    }
    for (const t of tasks) {
      if (t.study_date && Object.hasOwn(groups, t.study_date)) {
        groups[t.study_date].push(t);
      }
    }
    return groups;
  }, [tasks, upcomingDateStrings]);

  const laterDatesGrouped = useMemo(() => {
    const last7Day = upcomingDateStrings[upcomingDateStrings.length - 1];
    const groups = {};
    for (const t of tasks) {
      if (t.study_date && t.study_date > last7Day) {
        if (!groups[t.study_date]) groups[t.study_date] = [];
        groups[t.study_date].push(t);
      }
    }
    return Object.entries(groups).sort(([a], [b]) => a.localeCompare(b));
  }, [tasks, upcomingDateStrings]);

  const unscheduledTasks = useMemo(
    () => tasks.filter((t) => !t.study_date),
    [tasks]
  );

  const laterTaskCount = useMemo(
    () =>
      laterDatesGrouped.reduce((acc, [, list]) => acc + list.length, 0) +
      unscheduledTasks.length,
    [laterDatesGrouped, unscheduledTasks]
  );

  if (loading && tasks.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-24 px-4 gap-3">
        <span className="material-symbols-outlined text-4xl text-secondary animate-spin">
          progress_activity
        </span>
        <span className="font-label text-sm text-on-surface-variant">
          Loading schedule…
        </span>
      </div>
    );
  }

  if (tasks.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-24 px-4 text-center">
        <span className="material-symbols-outlined text-6xl text-outline-variant mb-4">
          calendar_month
        </span>
        <h2 className="font-serif text-2xl text-primary font-semibold mb-2">
          No schedule available
        </h2>
        <p className="font-body text-sm text-on-surface-variant max-w-sm mb-6">
          Upload a syllabus to generate your study timetable.
        </p>
        <button
          type="button"
          onClick={() => onNavigate("upload")}
          className="px-6 py-3 bg-primary text-on-primary rounded-lg font-label text-xs uppercase tracking-wider font-semibold cursor-pointer shadow-sm"
        >
          Upload Syllabus
        </button>
      </div>
    );
  }

  return (
    <div className="w-full px-4 sm:px-6 lg:px-10 py-8 max-w-6xl mx-auto space-y-8">
      {/* Title & Overall Progress */}
      <div className="bg-surface-container-lowest p-6 rounded-2xl border border-outline-variant/80 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
          <div>
            <h1 className="font-serif text-2xl sm:text-3xl text-primary font-bold">
              Study Timetable
            </h1>
            <p className="font-body text-xs sm:text-sm text-on-surface-variant mt-1">
              Today is{" "}
              <span className="font-semibold text-primary">
                {formatDateDisplay(todayStr)}
              </span>
            </p>
          </div>
          <div className="text-right sm:text-right">
            <span className="font-label text-xs font-semibold text-on-surface-variant uppercase tracking-wider">
              Overall Progress
            </span>
            <div className="font-serif text-2xl font-bold text-secondary">
              {completionPercentage}%{" "}
              <span className="text-xs font-normal text-on-surface-variant">
                ({totalDone}/{totalTasks} tasks)
              </span>
            </div>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="w-full h-3 bg-surface-container-high rounded-full overflow-hidden">
          <div
            className="h-full bg-secondary transition-all duration-500 rounded-full"
            style={{ width: `${completionPercentage}%` }}
          />
        </div>
      </div>

      {/* Summary Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {/* Due Today */}
        <div className="bg-surface-container-lowest p-5 rounded-xl border border-outline-variant/80 shadow-xs flex items-center gap-4 card-hover">
          <div className="w-12 h-12 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
            <span className="material-symbols-outlined text-2xl">today</span>
          </div>
          <div>
            <span className="font-label text-xs uppercase tracking-wider text-on-surface-variant font-semibold">
              Due Today
            </span>
            <div className="font-serif text-2xl font-bold text-primary">
              {dueToday.length}
            </div>
          </div>
        </div>

        {/* Done Today */}
        <div className="bg-surface-container-lowest p-5 rounded-xl border border-outline-variant/80 shadow-xs flex items-center gap-4 card-hover">
          <div className="w-12 h-12 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center">
            <span className="material-symbols-outlined text-2xl">task_alt</span>
          </div>
          <div>
            <span className="font-label text-xs uppercase tracking-wider text-on-surface-variant font-semibold">
              Done Today
            </span>
            <div className="font-serif text-2xl font-bold text-emerald-800">
              {doneToday.length}
            </div>
          </div>
        </div>

        {/* Behind Schedule */}
        <div className="bg-surface-container-lowest p-5 rounded-xl border border-outline-variant/80 shadow-xs flex items-center gap-4 card-hover">
          <div className="w-12 h-12 rounded-xl bg-error-container text-on-error-container flex items-center justify-center">
            <span className="material-symbols-outlined text-2xl">warning</span>
          </div>
          <div>
            <span className="font-label text-xs uppercase tracking-wider text-on-surface-variant font-semibold">
              Behind Schedule
            </span>
            <div className="font-serif text-2xl font-bold text-error">
              {behindSchedule.length}
            </div>
          </div>
        </div>
      </div>

      {/* Subject Exam Countdowns */}
      {subjectSummaries.length > 0 && (
        <section className="bg-surface-container-lowest border border-outline-variant/80 rounded-2xl p-6 shadow-xs">
          <div className="flex items-center gap-2 pb-3 mb-4 border-b border-outline-variant/40">
            <span className="material-symbols-outlined text-primary text-xl">
              event_upcoming
            </span>
            <h2 className="font-serif text-lg text-primary font-semibold">
              Subject Exam Countdowns
            </h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {subjectSummaries.map((subj) => {
              const pct = Math.round((subj.done / subj.total) * 100);
              return (
                <div
                  key={subj.subject}
                  className="p-4 rounded-xl bg-surface-container-low border border-outline-variant/60 flex flex-col gap-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`px-2 py-0.5 rounded font-label text-[11px] font-semibold truncate ${subjectColor(
                        subj.subject
                      )}`}
                    >
                      {subj.subject}
                    </span>
                    {subj.daysLeft !== null ? (
                      <span
                        className={`px-2 py-0.5 rounded font-label text-[10px] font-bold shrink-0 ${
                          subj.daysLeft <= 2
                            ? "bg-error text-on-error"
                            : subj.daysLeft <= 7
                            ? "bg-amber-500 text-white"
                            : "bg-tertiary-fixed text-on-tertiary-fixed"
                        }`}
                      >
                        {subj.daysLeft < 0
                          ? "Exam passed"
                          : subj.daysLeft === 0
                          ? "Exam today"
                          : `${subj.daysLeft}d left`}
                      </span>
                    ) : (
                      <span className="font-label text-[10px] text-on-surface-variant">
                        No exam date
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-between text-xs text-on-surface-variant font-body">
                    <span>
                      {subj.done}/{subj.total} completed ({pct}%)
                    </span>
                    {subj.examDate && <span>{formatDateDisplay(subj.examDate)}</span>}
                  </div>
                  <div className="w-full h-1.5 bg-surface-container-high rounded-full overflow-hidden">
                    <div
                      className="h-full bg-secondary rounded-full transition-all duration-500"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Behind Schedule Section (Red accent with actions) */}
      {behindSchedule.length > 0 && (
        <section className="bg-error-container/20 border border-error/40 rounded-2xl p-6 shadow-xs">
          <div className="flex items-center gap-2 pb-3 mb-4 border-b border-error/20">
            <span className="material-symbols-outlined text-error text-xl">
              notification_important
            </span>
            <h2 className="font-serif text-lg text-error font-semibold">
              Behind Schedule ({behindSchedule.length})
            </h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {behindSchedule.map((task) => (
              <div
                key={task.id}
                className="bg-surface-container-lowest p-4 rounded-xl border border-error/30 shadow-xs flex flex-col justify-between card-hover"
              >
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span
                      className={`px-2 py-0.5 rounded font-label text-[11px] font-semibold ${subjectColor(
                        task.subject
                      )}`}
                    >
                      {task.subject}
                    </span>
                    <span className="px-2 py-0.5 rounded font-label text-[10px] font-bold bg-error text-on-error">
                      Overdue (due {task.study_date})
                    </span>
                  </div>
                  <h3 className="font-serif text-sm font-semibold text-primary mb-1">
                    {task.title}
                  </h3>
                  <div className="flex items-center gap-2 text-on-surface-variant font-body text-xs mb-3">
                    <span className="capitalize">Status: {task.status.replace("_", " ")}</span>
                    {task.type !== "study" && (
                      <span className="px-1.5 py-0.5 rounded bg-surface-container font-label text-[10px] uppercase">
                        {task.type}
                      </span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate("board")}
                  className="w-full py-2 bg-error text-on-error rounded-lg font-label text-xs uppercase font-semibold cursor-pointer hover:bg-error/90 flex items-center justify-center gap-1.5 transition-colors"
                >
                  <span>Go to Board to Complete</span>
                  <span className="material-symbols-outlined text-sm">arrow_forward</span>
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Today's Tasks Section */}
      <section className="bg-surface-container-lowest border border-outline-variant/80 rounded-2xl p-6 shadow-xs">
        <div className="flex items-center justify-between pb-3 mb-4 border-b border-outline-variant/40">
          <div className="flex items-center gap-2">
            <span className="w-3 h-3 rounded-full bg-secondary" />
            <h2 className="font-serif text-lg text-primary font-semibold">
              Today&apos;s Plan ({dueToday.length})
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigate("board")}
            className="font-label text-xs uppercase font-semibold text-secondary hover:underline cursor-pointer flex items-center gap-1"
          >
            <span>Open Board</span>
            <span className="material-symbols-outlined text-sm">arrow_forward</span>
          </button>
        </div>

        {dueToday.length === 0 ? (
          <p className="font-body text-sm text-on-surface-variant py-6 text-center">
            No tasks scheduled for today. Great job or plan ahead!
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {dueToday.map((task) => {
              const isDone = task.status === "done";
              return (
                <div
                  key={task.id}
                  className={`p-4 rounded-xl border transition-all ${
                    isDone
                      ? "bg-emerald-50/50 border-emerald-200"
                      : "bg-surface-container-low border-outline-variant/60"
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <span
                      className={`px-2 py-0.5 rounded font-label text-[11px] font-semibold ${subjectColor(
                        task.subject
                      )}`}
                    >
                      {task.subject}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded font-label text-[10px] font-bold uppercase ${
                        isDone
                          ? "bg-emerald-100 text-emerald-800"
                          : task.status === "in_progress"
                          ? "bg-secondary-fixed text-on-secondary-fixed"
                          : "bg-surface-container-highest text-on-surface-variant"
                      }`}
                    >
                      {task.status.replace("_", " ")}
                    </span>
                  </div>
                  <h3 className="font-serif text-sm font-semibold text-primary mb-2">
                    {task.title}
                  </h3>
                  <div className="flex items-center justify-between text-xs text-on-surface-variant">
                    <span className="uppercase font-label text-[10px]">
                      {task.type}
                    </span>
                    {task.quiz_score != null && (
                      <span className="font-semibold text-emerald-800">
                        Score: {task.quiz_score}/5
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Upcoming Schedule */}
      <section className="bg-surface-container-lowest border border-outline-variant/80 rounded-2xl p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 mb-6 border-b border-outline-variant/40">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-primary text-xl">
              date_range
            </span>
            <h2 className="font-serif text-lg text-primary font-semibold">
              {showAllUpcoming
                ? "Full Upcoming Schedule"
                : "Upcoming Schedule (Next 7 Days)"}
            </h2>
          </div>
          {laterTaskCount > 0 && (
            <button
              type="button"
              onClick={() => setShowAllUpcoming((v) => !v)}
              className="px-3 py-1 rounded-lg border border-outline-variant font-label text-xs font-semibold text-primary hover:bg-surface-container cursor-pointer transition-colors"
            >
              {showAllUpcoming
                ? "Show Next 7 Days Only"
                : `Show All Upcoming (+${laterTaskCount})`}
            </button>
          )}
        </div>

        <div className="space-y-6">
          {upcomingDateStrings.map((dStr) => {
            const dateTasks = upcomingGrouped[dStr] || [];
            return (
              <div key={dStr} className="border-l-2 border-secondary/40 pl-4 py-1">
                <h3 className="font-serif text-sm font-bold text-primary mb-2">
                  {formatDateDisplay(dStr)}{" "}
                  <span className="text-xs font-normal font-body text-on-surface-variant">
                    ({dateTasks.length} {dateTasks.length === 1 ? "task" : "tasks"})
                  </span>
                </h3>
                {dateTasks.length === 0 ? (
                  <p className="font-body text-xs text-on-surface-variant italic">
                    No tasks scheduled
                  </p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    {dateTasks.map((task) => (
                      <UpcomingTaskCard key={task.id} task={task} />
                    ))}
                  </div>
                )}
              </div>
            );
          })}

          {showAllUpcoming &&
            laterDatesGrouped.map(([dStr, dateTasks]) => (
              <div key={dStr} className="border-l-2 border-outline-variant pl-4 py-1">
                <h3 className="font-serif text-sm font-bold text-primary mb-2">
                  {formatDateDisplay(dStr)}{" "}
                  <span className="text-xs font-normal font-body text-on-surface-variant">
                    ({dateTasks.length} {dateTasks.length === 1 ? "task" : "tasks"})
                  </span>
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {dateTasks.map((task) => (
                    <UpcomingTaskCard key={task.id} task={task} />
                  ))}
                </div>
              </div>
            ))}

          {showAllUpcoming && unscheduledTasks.length > 0 && (
            <div className="border-l-2 border-outline-variant/60 pl-4 py-1">
              <h3 className="font-serif text-sm font-bold text-primary mb-2">
                Unscheduled{" "}
                <span className="text-xs font-normal font-body text-on-surface-variant">
                  ({unscheduledTasks.length} {unscheduledTasks.length === 1 ? "task" : "tasks"})
                </span>
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {unscheduledTasks.map((task) => (
                  <UpcomingTaskCard key={task.id} task={task} />
                ))}
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
