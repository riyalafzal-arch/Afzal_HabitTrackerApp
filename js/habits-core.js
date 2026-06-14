/*
 * habits-core.js
 * Pure, side-effect-free logic for the habit tracker: date helpers, scheduling,
 * streak calculation and completion stats.
 *
 * Written as a UMD-ish module so the exact same code runs in the browser
 * (attached to `window.HabitsCore`) and under Node's test runner
 * (via `module.exports`).
 */
(function (global) {
  'use strict';

  var DAY_MS = 24 * 60 * 60 * 1000;
  var WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  /** Normalize a Date to local midnight. Accepts Date or anything `new Date()` accepts. */
  function startOfDay(date) {
    var d = date instanceof Date ? new Date(date.getTime()) : new Date(date);
    d.setHours(0, 0, 0, 0);
    return d;
  }

  /** Local date -> 'YYYY-MM-DD' (intentionally NOT UTC, to avoid off-by-one bugs). */
  function toDateKey(date) {
    var d = date instanceof Date ? date : new Date(date);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  /** 'YYYY-MM-DD' -> Date at local midnight. */
  function parseDateKey(key) {
    var parts = String(key).split('-').map(Number);
    return new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1);
  }

  /** Return a new Date n days from `date` (n may be negative), at local midnight. */
  function addDays(date, n) {
    var d = startOfDay(date);
    d.setDate(d.getDate() + n);
    return d;
  }

  /** Whole-day difference a - b (positive when a is later). */
  function dayDiff(a, b) {
    return Math.round((startOfDay(a).getTime() - startOfDay(b).getTime()) / DAY_MS);
  }

  /**
   * Is the habit scheduled on `date`?
   * `habit.frequency` is an array of weekday numbers (0=Sun .. 6=Sat).
   * An empty/missing array or a full week means "every day".
   */
  function isScheduledOn(habit, date) {
    var freq = habit && habit.frequency;
    if (!freq || freq.length === 0 || freq.length >= 7) return true;
    return freq.indexOf(startOfDay(date).getDay()) !== -1;
  }

  /** Was `habitId` completed on `date`? */
  function isCompletedOn(completions, habitId, date) {
    var key = toDateKey(date);
    return !!(completions && completions[habitId] && completions[habitId][key]);
  }

  function habitCreatedDate(habit, fallback) {
    if (habit && habit.createdAt) return parseDateKey(toDateKey(habit.createdAt));
    return startOfDay(fallback || new Date());
  }

  /**
   * Current streak: consecutive most-recent *scheduled* days that were completed.
   * Days the habit isn't scheduled are skipped (they don't break a streak).
   * Today gets a grace period: an unchecked-but-scheduled today does not break the
   * streak, it just isn't counted yet.
   */
  function currentStreak(habit, completions, todayInput) {
    var today = startOfDay(todayInput || new Date());
    var created = habitCreatedDate(habit, today);
    var cursor = new Date(today.getTime());

    if (isScheduledOn(habit, cursor) && !isCompletedOn(completions, habit.id, cursor)) {
      cursor = addDays(cursor, -1); // grace for an unfinished today
    }

    var streak = 0;
    var guard = 0;
    while (cursor.getTime() >= created.getTime() && guard < 4000) {
      guard++;
      if (isScheduledOn(habit, cursor)) {
        if (isCompletedOn(completions, habit.id, cursor)) {
          streak++;
        } else {
          break;
        }
      }
      cursor = addDays(cursor, -1);
    }
    return streak;
  }

  /** Longest streak ever achieved between the habit's creation date and today. */
  function longestStreak(habit, completions, todayInput) {
    var today = startOfDay(todayInput || new Date());
    var cursor = habitCreatedDate(habit, today);
    var best = 0;
    var run = 0;
    var guard = 0;
    while (cursor.getTime() <= today.getTime() && guard < 6000) {
      guard++;
      if (isScheduledOn(habit, cursor)) {
        if (isCompletedOn(completions, habit.id, cursor)) {
          run++;
          if (run > best) best = run;
        } else {
          run = 0;
        }
      }
      cursor = addDays(cursor, 1);
    }
    return best;
  }

  /**
   * Completion rate (0-100, rounded) across scheduled days in [fromDate, toDate].
   * The window is clamped to the habit's creation date so brand-new habits aren't
   * unfairly penalized for days before they existed.
   */
  function completionRate(habit, completions, fromDate, toDate) {
    var end = startOfDay(toDate);
    var cursor = startOfDay(fromDate);
    var created = habitCreatedDate(habit, cursor);
    if (cursor.getTime() < created.getTime()) cursor = created;

    var scheduled = 0;
    var done = 0;
    var guard = 0;
    while (cursor.getTime() <= end.getTime() && guard < 4000) {
      guard++;
      if (isScheduledOn(habit, cursor)) {
        scheduled++;
        if (isCompletedOn(completions, habit.id, cursor)) done++;
      }
      cursor = addDays(cursor, 1);
    }
    return scheduled === 0 ? 0 : Math.round((done / scheduled) * 100);
  }

  /** Total number of completions ever recorded for a habit. */
  function totalCompletions(completions, habitId) {
    if (!completions || !completions[habitId]) return 0;
    return Object.keys(completions[habitId]).length;
  }

  /** Habits scheduled for a given day, ignoring archived ones. */
  function habitsForDay(habits, date) {
    return (habits || []).filter(function (h) {
      return !h.archived && isScheduledOn(h, date);
    });
  }

  /**
   * Build an array of the last `count` days (oldest first), each annotated with
   * whether the habit was scheduled and/or completed — handy for heatmaps.
   */
  function buildHeatmap(habit, completions, todayInput, count) {
    var today = startOfDay(todayInput || new Date());
    var n = count || 91;
    var cells = [];
    for (var i = n - 1; i >= 0; i--) {
      var day = addDays(today, -i);
      cells.push({
        date: day,
        key: toDateKey(day),
        scheduled: isScheduledOn(habit, day),
        completed: isCompletedOn(completions, habit.id, day)
      });
    }
    return cells;
  }

  /** Aggregate "today" snapshot used by the dashboard progress ring. */
  function todaySummary(habits, completions, todayInput) {
    var today = startOfDay(todayInput || new Date());
    var due = habitsForDay(habits, today);
    var done = due.filter(function (h) {
      return isCompletedOn(completions, h.id, today);
    }).length;
    return {
      total: due.length,
      done: done,
      remaining: due.length - done,
      percent: due.length === 0 ? 0 : Math.round((done / due.length) * 100)
    };
  }

  var HabitsCore = {
    DAY_MS: DAY_MS,
    WEEKDAYS: WEEKDAYS,
    startOfDay: startOfDay,
    toDateKey: toDateKey,
    parseDateKey: parseDateKey,
    addDays: addDays,
    dayDiff: dayDiff,
    isScheduledOn: isScheduledOn,
    isCompletedOn: isCompletedOn,
    currentStreak: currentStreak,
    longestStreak: longestStreak,
    completionRate: completionRate,
    totalCompletions: totalCompletions,
    habitsForDay: habitsForDay,
    buildHeatmap: buildHeatmap,
    todaySummary: todaySummary
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = HabitsCore;
  } else {
    global.HabitsCore = HabitsCore;
  }
})(typeof window !== 'undefined' ? window : globalThis);
