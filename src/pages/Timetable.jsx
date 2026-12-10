/**
 * Timetable – Compact schedule dashboard computed from loaded tasks.
 *
 * Props:
 *   tasks      – array of task objects from Supabase
 *   loading    – boolean indicating initial fetch in progress
 *   onNavigate – function to switch views (e.g. "board", "upload")
 */
import { useState, useEffect, useMemo } from "react";
import { subjectColor } from "../utils/subjects";
import {
  getTodayDateString,
  getUpcomingDateStrings,
  formatDateDisplay,
} from "../utils/dates";

function CompactTaskRow({ task, badgeText, badgeClass, mutedDone = false }) {
  const isDone = task.status === "done";
  return (
    <div
      className={`px-3 py-2 rounded-lg border flex items-center justify-between gap-2.5 ${
        isDone && mutedDone
          ? "bg-emerald-50/40 border-emerald-200/80"
          : "bg-surface-container-low border-outline-variant/60"
      }`}
    >
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 mb-0.5">
          <span
            className={`px-1.5 py-0.5 rounded font-label text-[10px] font-semibold truncate max-w-[130px] ${subjectColor(
              task.subject
            )}`}
          >
            {task.subject}
          </span>
          {task.type !== "study" && (
            <span className="px-1.5 py-0.5 rounded bg-surface-container font-label text-[9px] uppercase text-on-surface-variant">
              {task.type}
            </span>
          )}
          {task.quiz_score != null && (
            <span className="font-label text-[10px] font-semibold text-emerald-800">
              {task.quiz_score}/5
            </span>
          )}
        </div>
        <p
          className={`font-serif text-xs font-medium truncate ${
            isDone && mutedDone
              ? "text-on-surface-variant line-through"
              : "text-primary"
          }`}
        >
          {task.title}
        </p>
      </div>

      {badgeText && (
        <span
          className={`px-1.5 py-0.5 rounded font-label text-[10px] font-bold uppercase shrink-0 ${badgeClass}`}
        >
          {badgeText}
        </span>
      )}
    </div>
  );
}

function ScheduleDayGroup({ label, tasks, accentClass }) {
  return (
    <div className={`border-l-2 ${accentClass} pl-3`}>
      <h3 className="font-serif text-xs font-bold text-primary mb-1.5">
        {label}{" "}
        <span className="font-body font-normal text-on-surface-variant">
          ({tasks.length})
        </span>
      </h3>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {tasks.map((task) => (
          <CompactTaskRow
            key={task.id}
            task={task}
            mutedDone
            badgeText={task.status === "done" ? "Done" : null}
            badgeClass="bg-emerald-100 text-emerald-800"
          />
        ))}
      </div>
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

  const activeUpcomingDates = useMemo(
    () =>
      upcomingDateStrings.filter(
        (dStr) => (upcomingGrouped[dStr] || []).length > 0
      ),
    [upcomingDateStrings, upcomingGrouped]
  );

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
    <div className="w-full px-4 sm:px-6 lg:px-10 py-5 max-w-7xl mx-auto space-y-5">
      {/* Compact Header: Title + Inline Stats + Overall Progress */}
      <section className="bg-surface-container-lowest p-4 sm:p-5 rounded-2xl border border-outline-variant/80 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-3">
          <div>
            <div className="flex items-baseline gap-3 flex-wrap">
              <h1 className="font-serif text-2xl text-primary font-bold leading-tight">
                Study Timetable
              </h1>
              <span className="font-body text-xs text-on-surface-variant">
                Today:{" "}
                <strong className="text-primary">
                  {formatDateDisplay(todayStr)}
                </strong>
              </span>
            </div>
          </div>

          {/* Inline Stat Pills + Overall % */}
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-surface-container-low border border-outline-variant/60">
              <span className="material-symbols-outlined text-sm text-primary">
                today
              </span>
              <span className="font-label text-[11px] text-on-surface-variant">
                Due Today:
              </span>
              <span className="font-serif text-sm font-bold text-primary">
                {dueToday.length}
              </span>
            </div>

            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200/80">
              <span className="material-symbols-outlined text-sm text-emerald-800">
                task_alt
              </span>
              <span className="font-label text-[11px] text-emerald-900">
                Done Today:
              </span>
              <span className="font-serif text-sm font-bold text-emerald-800">
                {doneToday.length}
              </span>
            </div>

            <div
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border ${
                behindSchedule.length > 0
                  ? "bg-error-container/40 border-error/40"
                  : "bg-surface-container-low border-outline-variant/60"
              }`}
            >
              <span
                className={`material-symbols-outlined text-sm ${
                  behindSchedule.length > 0
                    ? "text-error"
                    : "text-on-surface-variant"
                }`}
              >
                warning
              </span>
              <span className="font-label text-[11px] text-on-surface-variant">
                Behind:
              </span>
              <span
                className={`font-serif text-sm font-bold ${
                  behindSchedule.length > 0 ? "text-error" : "text-primary"
                }`}
              >
                {behindSchedule.length}
              </span>
            </div>

            <div className="flex items-baseline gap-1.5 pl-1">
              <span className="font-serif text-lg font-bold text-secondary">
                {completionPercentage}%
              </span>
              <span className="font-label text-[11px] text-on-surface-variant">
                ({totalDone}/{totalTasks})
              </span>
            </div>
          </div>
        </div>

        <div className="w-full h-2 bg-surface-container-high rounded-full overflow-hidden">
          <div
            className="h-full bg-secondary transition-all duration-500 rounded-full"
            style={{ width: `${completionPercentage}%` }}
          />
        </div>
      </section>

      {/* Main 2-Column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left / Main Column: Overdue, Today, Upcoming */}
        <div className="lg:col-span-8 space-y-5">
          {/* Behind Schedule (Compact Alert List) */}
          {behindSchedule.length > 0 && (
            <section className="bg-error-container/15 border border-error/40 rounded-2xl p-4 shadow-xs">
              <div className="flex items-center justify-between gap-2 pb-2.5 mb-3 border-b border-error/20">
                <div className="flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-error text-lg">
                    notification_important
                  </span>
                  <h2 className="font-serif text-base text-error font-semibold">
                    Behind Schedule ({behindSchedule.length})
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate("board")}
                  className="px-2.5 py-1 bg-error text-on-error rounded-md font-label text-[11px] uppercase font-semibold cursor-pointer hover:bg-error/90 flex items-center gap-1 transition-colors"
                >
                  Open Board
                  <span className="material-symbols-outlined text-xs">
                    arrow_forward
                  </span>
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {behindSchedule.map((task) => (
                  <CompactTaskRow
                    key={task.id}
                    task={task}
                    badgeText={`Due ${task.study_date}`}
                    badgeClass="bg-error text-on-error"
                  />
                ))}
              </div>
            </section>
          )}

          {/* Today's Plan */}
          <section className="bg-surface-container-lowest border border-outline-variant/80 rounded-2xl p-4 shadow-xs">
            <div className="flex items-center justify-between pb-2.5 mb-3 border-b border-outline-variant/40">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-secondary" />
                <h2 className="font-serif text-base text-primary font-semibold">
                  Today&apos;s Plan ({dueToday.length})
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate("board")}
                className="font-label text-[11px] uppercase font-semibold text-secondary hover:underline cursor-pointer flex items-center gap-1"
              >
                Open Board
                <span className="material-symbols-outlined text-sm">
                  arrow_forward
                </span>
              </button>
            </div>

            {dueToday.length === 0 ? (
              <p className="font-body text-xs text-on-surface-variant py-3 text-center">
                No tasks scheduled for today.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {dueToday.map((task) => (
                  <CompactTaskRow
                    key={task.id}
                    task={task}
                    badgeText={task.status.replace("_", " ")}
                    badgeClass={
                      task.status === "done"
                        ? "bg-emerald-100 text-emerald-800"
                        : task.status === "in_progress"
                        ? "bg-secondary-fixed text-on-secondary-fixed"
                        : "bg-surface-container-highest text-on-surface-variant"
                    }
                  />
                ))}
              </div>
            )}
          </section>

          {/* Upcoming Schedule */}
          <section className="bg-surface-container-lowest border border-outline-variant/80 rounded-2xl p-4 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 mb-3 border-b border-outline-variant/40">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-primary text-lg">
                  date_range
                </span>
                <h2 className="font-serif text-base text-primary font-semibold">
                  {showAllUpcoming
                    ? "All Upcoming Schedule"
                    : "Next 7 Days"}
                </h2>
              </div>
              {laterTaskCount > 0 && (
                <button
                  type="button"
                  onClick={() => setShowAllUpcoming((v) => !v)}
                  className="px-2.5 py-1 rounded-lg border border-outline-variant font-label text-[11px] font-semibold text-primary hover:bg-surface-container cursor-pointer transition-colors"
                >
                  {showAllUpcoming
                    ? "Next 7 Days Only"
                    : `Show All (+${laterTaskCount})`}
                </button>
              )}
            </div>

            {/* 7-day cadence overview strip */}
            <div className="grid grid-cols-7 gap-1.5 mb-4">
              {upcomingDateStrings.map((dStr) => {
                const count = (upcomingGrouped[dStr] || []).length;
                const [y, m, d] = dStr.split("-").map(Number);
                const dateObj = new Date(y, m - 1, d);
                const weekday = dateObj.toLocaleDateString("en-US", {
                  weekday: "short",
                });
                return (
                  <div
                    key={dStr}
                    className={`px-1.5 py-1.5 rounded-lg border text-center ${
                      count > 0
                        ? "bg-secondary-fixed/25 border-secondary/40"
                        : "bg-surface-container-low border-outline-variant/40 opacity-65"
                    }`}
                  >
                    <div className="font-label text-[10px] uppercase text-on-surface-variant">
                      {weekday}
                    </div>
                    <div className="font-serif text-xs font-bold text-primary">
                      {d}
                    </div>
                    <div
                      className={`font-label text-[10px] font-semibold ${
                        count > 0 ? "text-secondary" : "text-on-surface-variant"
                      }`}
                    >
                      {count > 0 ? `${count}` : "—"}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Active days list (omits empty days so there's zero dead space) */}
            {activeUpcomingDates.length === 0 && !showAllUpcoming ? (
              <p className="font-body text-xs text-on-surface-variant py-2 text-center italic">
                No tasks scheduled in the next 7 days.
              </p>
            ) : (
              <div className="space-y-3">
                {activeUpcomingDates.map((dStr) => (
                  <ScheduleDayGroup
                    key={dStr}
                    label={formatDateDisplay(dStr)}
                    tasks={upcomingGrouped[dStr] || []}
                    accentClass="border-secondary/50"
                  />
                ))}

                {showAllUpcoming &&
                  laterDatesGrouped.map(([dStr, dateTasks]) => (
                    <ScheduleDayGroup
                      key={dStr}
                      label={formatDateDisplay(dStr)}
                      tasks={dateTasks}
                      accentClass="border-outline-variant"
                    />
                  ))}

                {showAllUpcoming && unscheduledTasks.length > 0 && (
                  <ScheduleDayGroup
                    label="Unscheduled"
                    tasks={unscheduledTasks}
                    accentClass="border-outline-variant/60"
                  />
                )}
              </div>
            )}
          </section>
        </div>

        {/* Right Sidebar: Subject Exam Countdowns */}
        {subjectSummaries.length > 0 && (
          <aside className="lg:col-span-4 bg-surface-container-lowest border border-outline-variant/80 rounded-2xl p-4 shadow-xs">
            <div className="flex items-center gap-2 pb-2.5 mb-3 border-b border-outline-variant/40">
              <span className="material-symbols-outlined text-primary text-lg">
                event_upcoming
              </span>
              <h2 className="font-serif text-base text-primary font-semibold">
                Subject Countdowns
              </h2>
            </div>

            <div className="space-y-2.5">
              {subjectSummaries.map((subj) => {
                const pct = Math.round((subj.done / subj.total) * 100);
                return (
                  <div
                    key={subj.subject}
                    className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/60 flex flex-col gap-1.5"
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
                          className={`px-1.5 py-0.5 rounded font-label text-[10px] font-bold shrink-0 ${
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

                    <div className="flex items-center justify-between text-[11px] text-on-surface-variant font-body">
                      <span>
                        {subj.done}/{subj.total} done ({pct}%)
                      </span>
                      {subj.examDate && (
                        <span>{formatDateDisplay(subj.examDate)}</span>
                      )}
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
          </aside>
        )}
      </div>
    </div>
  );
}
