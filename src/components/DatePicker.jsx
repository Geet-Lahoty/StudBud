import { useState, useRef, useEffect, useLayoutEffect } from "react";
import { createPortal } from "react-dom";
import { formatLocalDate, getTodayDateString } from "../utils/dates";

const DEFAULT_PRESETS = [
  { label: "Tomorrow", days: 1 },
  { label: "7 days", days: 7 },
  { label: "14 days", days: 14 },
  { label: "30 days", days: 30 },
];

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

function addDays(dateStr, days) {
  const [y, m, d] = dateStr.split("-").map(Number);
  return formatLocalDate(new Date(y, m - 1, d + days));
}

function parseDateParts(dateStr) {
  if (!dateStr) return null;
  const [y, m, d] = dateStr.split("-").map(Number);
  if (!y || !m || !d) return null;
  return { year: y, month: m - 1, day: d };
}

function formatTriggerDate(dateStr) {
  const parts = parseDateParts(dateStr);
  if (!parts) return "";
  return new Date(parts.year, parts.month, parts.day).toLocaleDateString(
    "en-US",
    {
      weekday: "short",
      month: "short",
      day: "numeric",
      year: "numeric",
    }
  );
}

function relativeTag(dateStr, todayStr) {
  const target = parseDateParts(dateStr);
  const today = parseDateParts(todayStr);
  if (!target || !today) return null;
  const t1 = new Date(today.year, today.month, today.day);
  const t2 = new Date(target.year, target.month, target.day);
  const diff = Math.round((t2 - t1) / (1000 * 60 * 60 * 24));
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  if (diff > 1) return `in ${diff}d`;
  if (diff === -1) return "Yesterday";
  return `${Math.abs(diff)}d ago`;
}

export default function DatePicker({
  id,
  value = "",
  onChange,
  minDate = "",
  placeholder = "Select date…",
  presets = DEFAULT_PRESETS,
  allowClear = false,
  className = "",
}) {
  const todayStr = getTodayDateString();
  const initialParts = parseDateParts(value) || parseDateParts(todayStr);

  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState(initialParts.year);
  const [viewMonth, setViewMonth] = useState(initialParts.month);
  const [coords, setCoords] = useState({ top: 0, left: 0, width: 300 });

  const triggerRef = useRef(null);
  const popoverRef = useRef(null);

  const syncViewToDate = (dateStr) => {
    const parts = parseDateParts(dateStr) || parseDateParts(todayStr);
    setViewYear(parts.year);
    setViewMonth(parts.month);
  };

  const toggleOpen = () => {
    if (!open) {
      syncViewToDate(value || minDate || todayStr);
    }
    setOpen((v) => !v);
  };

  // Position portal popover cleanly inside viewport
  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return;

    const updatePosition = () => {
      const rect = triggerRef.current.getBoundingClientRect();
      const popoverWidth = Math.min(312, window.innerWidth - 24);
      const estimatedHeight = 350;
      const spaceBelow = window.innerHeight - rect.bottom;
      const openUpward =
        spaceBelow < estimatedHeight && rect.top > estimatedHeight;

      const top = openUpward
        ? Math.max(12, rect.top - estimatedHeight - 6)
        : Math.min(window.innerHeight - estimatedHeight - 12, rect.bottom + 6);

      const left = Math.max(
        12,
        Math.min(rect.left, window.innerWidth - popoverWidth - 12)
      );

      setCoords({ top, left, width: popoverWidth });
    };

    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [open]);

  // Close on outside click or Escape (capture phase so parent modal stays open)
  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e) => {
      if (
        triggerRef.current?.contains(e.target) ||
        popoverRef.current?.contains(e.target)
      ) {
        return;
      }
      setOpen(false);
    };

    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown, { capture: true });
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown, { capture: true });
    };
  }, [open]);

  const handleSelectDate = (dateStr) => {
    if (minDate && dateStr < minDate) return;
    onChange(dateStr);
    setOpen(false);
  };

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  // Build calendar cells for viewYear / viewMonth
  const firstDayOfWeek = new Date(viewYear, viewMonth, 1).getDay();
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < firstDayOfWeek; i++) {
    cells.push(null);
  }
  for (let day = 1; day <= daysInMonth; day++) {
    cells.push({
      day,
      dateStr: formatLocalDate(new Date(viewYear, viewMonth, day)),
    });
  }

  const monthLabel = new Date(viewYear, viewMonth, 1).toLocaleDateString(
    "en-US",
    { month: "long", year: "numeric" }
  );

  const visiblePresets = presets
    .map((p) => ({
      ...p,
      dateStr: addDays(todayStr, p.days),
    }))
    .filter((p) => !minDate || p.dateStr >= minDate);

  const rel = value ? relativeTag(value, todayStr) : null;

  return (
    <div className={`relative ${className}`}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        onClick={toggleOpen}
        aria-haspopup="dialog"
        aria-expanded={open}
        className={`w-full bg-surface-container-low border text-left px-3 py-2 rounded-lg text-sm font-body flex items-center justify-between gap-2 transition-colors cursor-pointer ${
          open
            ? "border-secondary ring-2 ring-secondary/20"
            : "border-outline-variant hover:border-secondary/70"
        }`}
      >
        <span className="flex items-center gap-2 min-w-0">
          <span className="material-symbols-outlined text-base text-secondary shrink-0">
            calendar_month
          </span>
          <span
            className={`truncate ${
              value ? "text-primary font-medium" : "text-on-surface-variant"
            }`}
          >
            {value ? formatTriggerDate(value) : placeholder}
          </span>
        </span>

        <span className="flex items-center gap-1.5 shrink-0">
          {rel && (
            <span className="px-1.5 py-0.5 rounded bg-secondary-fixed/60 text-on-secondary-fixed font-label text-[10px] font-semibold">
              {rel}
            </span>
          )}
          {allowClear && value && (
            <span
              role="button"
              tabIndex={0}
              aria-label="Clear date"
              onClick={(e) => {
                e.stopPropagation();
                onChange("");
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  e.stopPropagation();
                  onChange("");
                }
              }}
              className="p-0.5 rounded text-on-surface-variant hover:text-error hover:bg-surface-container transition-colors"
            >
              <span className="material-symbols-outlined text-sm leading-none">
                close
              </span>
            </span>
          )}
        </span>
      </button>

      {open &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label="Choose date"
            style={{
              position: "fixed",
              top: `${coords.top}px`,
              left: `${coords.left}px`,
              width: `${coords.width}px`,
            }}
            className="z-[150] bg-surface-container-lowest border border-outline-variant rounded-xl shadow-2xl p-3.5 animate-modal-panel"
          >
            {/* Quick Presets */}
            {visiblePresets.length > 0 && (
              <div className="pb-2.5 mb-2.5 border-b border-outline-variant/50">
                <p className="font-label text-[10px] uppercase tracking-wider font-semibold text-on-surface-variant mb-1.5">
                  Quick Select
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {visiblePresets.map((p) => {
                    const active = value === p.dateStr;
                    return (
                      <button
                        key={p.label}
                        type="button"
                        onClick={() => handleSelectDate(p.dateStr)}
                        className={`px-2.5 py-1 rounded-md font-label text-[11px] font-semibold border transition-colors cursor-pointer ${
                          active
                            ? "bg-secondary text-on-secondary border-secondary"
                            : "bg-surface-container-low text-primary border-outline-variant/70 hover:border-secondary/60 hover:bg-secondary-fixed/25"
                        }`}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Month Header */}
            <div className="flex items-center justify-between mb-2">
              <button
                type="button"
                onClick={handlePrevMonth}
                aria-label="Previous month"
                className="p-1 rounded-lg text-on-surface-variant hover:text-primary hover:bg-surface-container cursor-pointer transition-colors"
              >
                <span className="material-symbols-outlined text-lg leading-none">
                  chevron_left
                </span>
              </button>
              <span className="font-serif text-sm font-semibold text-primary">
                {monthLabel}
              </span>
              <button
                type="button"
                onClick={handleNextMonth}
                aria-label="Next month"
                className="p-1 rounded-lg text-on-surface-variant hover:text-primary hover:bg-surface-container cursor-pointer transition-colors"
              >
                <span className="material-symbols-outlined text-lg leading-none">
                  chevron_right
                </span>
              </button>
            </div>

            {/* Weekday Header */}
            <div className="grid grid-cols-7 gap-1 mb-1">
              {WEEKDAYS.map((wd) => (
                <div
                  key={wd}
                  className="text-center font-label text-[10px] uppercase tracking-wider text-on-surface-variant font-semibold py-0.5"
                >
                  {wd}
                </div>
              ))}
            </div>

            {/* Day Grid */}
            <div className="grid grid-cols-7 gap-1">
              {cells.map((cell, idx) => {
                if (!cell) {
                  return <div key={`empty-${idx}`} />;
                }
                const isDisabled = Boolean(minDate && cell.dateStr < minDate);
                const isSelected = value === cell.dateStr;
                const isToday = cell.dateStr === todayStr;

                return (
                  <button
                    key={cell.dateStr}
                    type="button"
                    disabled={isDisabled}
                    onClick={() => handleSelectDate(cell.dateStr)}
                    className={`h-8 rounded-lg font-label text-xs transition-colors flex items-center justify-center ${
                      isDisabled
                        ? "text-on-surface-variant/30 cursor-not-allowed"
                        : isSelected
                        ? "bg-secondary text-on-secondary font-bold shadow-xs cursor-pointer"
                        : isToday
                        ? "bg-secondary-fixed/35 text-secondary font-bold ring-1 ring-secondary/40 hover:bg-secondary-fixed/60 cursor-pointer"
                        : "text-primary hover:bg-surface-container cursor-pointer"
                    }`}
                  >
                    {cell.day}
                  </button>
                );
              })}
            </div>

            {/* Footer Actions */}
            <div className="mt-2.5 pt-2 border-t border-outline-variant/40 flex items-center justify-between">
              <button
                type="button"
                disabled={Boolean(minDate && todayStr < minDate)}
                onClick={() => handleSelectDate(todayStr)}
                className="font-label text-[11px] font-semibold text-secondary hover:underline cursor-pointer disabled:opacity-40"
              >
                Jump to Today
              </button>
              {allowClear && value && (
                <button
                  type="button"
                  onClick={() => {
                    onChange("");
                    setOpen(false);
                  }}
                  className="font-label text-[11px] text-on-surface-variant hover:text-error cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
