/**
 * Format a Date object as YYYY-MM-DD using local time.
 * @param {Date} d
 * @returns {string}
 */
export function formatLocalDate(d) {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Return today's local date as YYYY-MM-DD.
 * @returns {string}
 */
export function getTodayDateString() {
  return formatLocalDate(new Date());
}

/**
 * Return the next `count` local YYYY-MM-DD date strings after `fromDateStr`.
 * @param {string} fromDateStr
 * @param {number} count
 * @returns {string[]}
 */
export function getUpcomingDateStrings(fromDateStr, count = 7) {
  const [y, m, day] = fromDateStr.split("-").map(Number);
  const dates = [];
  for (let i = 1; i <= count; i++) {
    dates.push(formatLocalDate(new Date(y, m - 1, day + i)));
  }
  return dates;
}

/**
 * Format a YYYY-MM-DD string for UI display (e.g. "Thu, Dec 10").
 * @param {string} dateStr
 * @returns {string}
 */
export function formatDateDisplay(dateStr) {
  try {
    const [y, m, d] = dateStr.split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
    });
  } catch {
    return dateStr;
  }
}
