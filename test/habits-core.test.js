'use strict';

const test = require('node:test');
const assert = require('node:assert');
const Core = require('../js/habits-core.js');

// A fixed "today" so the tests are deterministic regardless of when they run.
// 2026-06-14 is a Sunday.
const TODAY = new Date(2026, 5, 14);

function dailyHabit(createdAt) {
  return { id: 'h1', name: 'Daily', frequency: [], createdAt: createdAt || '2026-01-01' };
}

function weekdayHabit(createdAt) {
  // Mon–Fri only
  return { id: 'h2', name: 'Weekdays', frequency: [1, 2, 3, 4, 5], createdAt: createdAt || '2026-01-01' };
}

// Helper to build a completions map from date keys for one habit.
function completionsFor(habitId, keys) {
  const map = {};
  map[habitId] = {};
  keys.forEach((k) => { map[habitId][k] = true; });
  return map;
}

test('toDateKey formats local dates as YYYY-MM-DD', () => {
  assert.strictEqual(Core.toDateKey(new Date(2026, 5, 9)), '2026-06-09');
  assert.strictEqual(Core.toDateKey(new Date(2026, 11, 31)), '2026-12-31');
});

test('parseDateKey round-trips with toDateKey', () => {
  const key = '2026-03-07';
  assert.strictEqual(Core.toDateKey(Core.parseDateKey(key)), key);
});

test('addDays and dayDiff are consistent', () => {
  const d = Core.addDays(TODAY, -10);
  assert.strictEqual(Core.dayDiff(TODAY, d), 10);
});

test('isScheduledOn treats empty/full frequency as every day', () => {
  assert.strictEqual(Core.isScheduledOn(dailyHabit(), TODAY), true); // Sunday
  assert.strictEqual(Core.isScheduledOn({ frequency: [0, 1, 2, 3, 4, 5, 6] }, TODAY), true);
});

test('isScheduledOn respects specific weekdays', () => {
  // TODAY is Sunday (0) -> weekday-only habit is NOT scheduled
  assert.strictEqual(Core.isScheduledOn(weekdayHabit(), TODAY), false);
  // The previous Friday IS scheduled
  const friday = Core.addDays(TODAY, -2);
  assert.strictEqual(Core.isScheduledOn(weekdayHabit(), friday), true);
});

test('currentStreak counts consecutive completed days up to today', () => {
  const habit = dailyHabit();
  const keys = [
    Core.toDateKey(TODAY),
    Core.toDateKey(Core.addDays(TODAY, -1)),
    Core.toDateKey(Core.addDays(TODAY, -2))
  ];
  const completions = completionsFor(habit.id, keys);
  assert.strictEqual(Core.currentStreak(habit, completions, TODAY), 3);
});

test('currentStreak gives today a grace period when not yet done', () => {
  const habit = dailyHabit();
  // Completed yesterday and the day before, but NOT today.
  const keys = [
    Core.toDateKey(Core.addDays(TODAY, -1)),
    Core.toDateKey(Core.addDays(TODAY, -2))
  ];
  const completions = completionsFor(habit.id, keys);
  // Streak is 2 (today not done, but it doesn't break the streak yet).
  assert.strictEqual(Core.currentStreak(habit, completions, TODAY), 2);
});

test('currentStreak breaks on a missed scheduled day', () => {
  const habit = dailyHabit();
  // Today + 2 days ago done, but yesterday missed.
  const keys = [
    Core.toDateKey(TODAY),
    Core.toDateKey(Core.addDays(TODAY, -2))
  ];
  const completions = completionsFor(habit.id, keys);
  assert.strictEqual(Core.currentStreak(habit, completions, TODAY), 1);
});

test('currentStreak skips unscheduled days without breaking', () => {
  const habit = weekdayHabit();
  // TODAY is Sunday. Last Thu & Fri completed; Sat/Sun are not scheduled.
  const thursday = Core.addDays(TODAY, -3);
  const friday = Core.addDays(TODAY, -2);
  const completions = completionsFor(habit.id, [
    Core.toDateKey(thursday),
    Core.toDateKey(friday)
  ]);
  // Weekend isn't scheduled, so the Thu+Fri streak still stands at 2.
  assert.strictEqual(Core.currentStreak(habit, completions, TODAY), 2);
});

test('longestStreak finds the best historical run', () => {
  const habit = dailyHabit('2026-06-01');
  // Build a run of 4, a gap, then a run of 2.
  const keys = [
    '2026-06-02', '2026-06-03', '2026-06-04', '2026-06-05', // run of 4
    // 06-06 missed
    '2026-06-07', '2026-06-08' // run of 2
  ];
  const completions = completionsFor(habit.id, keys);
  assert.strictEqual(Core.longestStreak(habit, completions, TODAY), 4);
});

test('completionRate is the percentage of scheduled days completed', () => {
  const habit = dailyHabit('2026-06-10');
  // Window 06-10..06-14 = 5 scheduled days; complete 3 of them.
  const completions = completionsFor(habit.id, ['2026-06-10', '2026-06-12', '2026-06-14']);
  const rate = Core.completionRate(habit, completions, Core.parseDateKey('2026-06-10'), TODAY);
  assert.strictEqual(rate, 60);
});

test('completionRate clamps the window to the creation date', () => {
  const habit = dailyHabit('2026-06-13'); // created 1 day before TODAY
  // Only 06-13 and 06-14 count (2 scheduled days). Complete both => 100%.
  const completions = completionsFor(habit.id, ['2026-06-13', '2026-06-14']);
  const rate = Core.completionRate(habit, completions, Core.parseDateKey('2026-06-01'), TODAY);
  assert.strictEqual(rate, 100);
});

test('todaySummary aggregates due vs done correctly', () => {
  const habits = [
    dailyHabit(),                 // scheduled today (Sun)
    weekdayHabit(),               // NOT scheduled today (Sun)
    { id: 'h3', frequency: [], createdAt: '2026-01-01', archived: true } // archived -> excluded
  ];
  const completions = completionsFor('h1', [Core.toDateKey(TODAY)]);
  const summary = Core.todaySummary(habits, completions, TODAY);
  assert.strictEqual(summary.total, 1);
  assert.strictEqual(summary.done, 1);
  assert.strictEqual(summary.percent, 100);
});

test('buildHeatmap returns the requested number of annotated cells', () => {
  const habit = dailyHabit('2026-01-01');
  const completions = completionsFor(habit.id, [Core.toDateKey(TODAY)]);
  const cells = Core.buildHeatmap(habit, completions, TODAY, 30);
  assert.strictEqual(cells.length, 30);
  const last = cells[cells.length - 1];
  assert.strictEqual(last.key, Core.toDateKey(TODAY));
  assert.strictEqual(last.completed, true);
});
