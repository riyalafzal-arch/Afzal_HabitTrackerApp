# ✅ Habito — Habit Tracker

A clean, fast, **offline-first habit tracker** web app. Build streaks, check off
habits with one tap, and watch your progress fill in on a GitHub-style heatmap.

Zero dependencies, zero build step, zero accounts — it's just HTML, CSS and
vanilla JavaScript, and all your data lives privately in your browser.

## Features

- **Today dashboard** — a daily progress ring and one-tap check-ins for every
  habit scheduled today.
- **Flexible schedules** — repeat a habit every day or on specific weekdays
  (with handy "Weekdays" / "Weekends" labels).
- **Streaks** — automatic current-streak and best-streak tracking that correctly
  skips non-scheduled days and gives today a grace period.
- **Stats & heatmaps** — completion rates plus a 13-week contribution heatmap
  per habit.
- **Personalization** — pick an emoji and color for each habit; light & dark
  themes (follows your OS by default).
- **Your data, your control** — everything is stored in `localStorage`. Export a
  JSON backup or import one any time.
- **Archive, don't lose** — archive habits you're pausing without deleting their
  history.
- **Responsive** — designed mobile-first, works great on desktop too.

## Getting started

You have two easy options.

### Option 1 — just open the file

Open `index.html` directly in your browser. That's it. (Scripts are plain
`<script>` tags, so it works straight off the filesystem.)

### Option 2 — run the tiny dev server

This serves the app over `http://localhost` (useful for a more browser-like
environment). Requires [Node.js](https://nodejs.org/).

```bash
npm start
# then open the printed URL, e.g. http://localhost:4173
```

You can change the port with `PORT=8080 npm start`.

## Running the tests

The core logic (date math, scheduling, streaks, completion rates) is covered by
unit tests using Node's built-in test runner — no dependencies to install.

```bash
npm test
```

## Project structure

```
.
├── index.html              # App shell & markup
├── css/
│   └── styles.css          # All styles + light/dark theme tokens
├── js/
│   ├── habits-core.js      # Pure logic: dates, scheduling, streaks, stats (also runs in Node)
│   ├── storage.js          # localStorage load/save with seed data & safe fallbacks
│   └── app.js              # UI rendering, check-ins, modal, theming, import/export
├── scripts/
│   └── serve.js            # Zero-dependency static dev server
├── test/
│   └── habits-core.test.js # Unit tests for the core logic
└── package.json
```

## How streaks are calculated

- A streak counts **consecutive scheduled days that were completed**. Days a
  habit isn't scheduled for are skipped — they never break a streak.
- **Today gets a grace period**: an unchecked-but-scheduled today doesn't break
  your streak, it just isn't counted until you check it off.
- **Best streak** is the longest such run since the habit was created.

## Privacy

Habito has no backend and makes no network requests. All habits and check-ins
are stored locally in your browser via `localStorage`. Clearing your browser
data will remove them — use **Export** to keep a backup.

## License

MIT
