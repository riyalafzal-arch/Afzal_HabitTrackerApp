/*
 * app.js
 * UI layer: renders views, handles check-ins, the add/edit modal, theming and
 * import/export. Pure logic lives in habits-core.js; persistence in storage.js.
 */
(function () {
  'use strict';

  var Core = window.HabitsCore;
  var Storage = window.HabitStorage;
  var RING_CIRCUMFERENCE = 326.726; // 2 * PI * r(52)

  var EMOJIS = ['💧', '📚', '🏃', '🧘', '💪', '🥗', '😴', '☀️', '🦷', '🚭',
    '✍️', '🎯', '🎸', '🧠', '💰', '🌱', '🐶', '📵', '🚶', '🧹', '☕', '🍎', '💊', '🙏'];

  var COLORS = ['#6366f1', '#38bdf8', '#34d399', '#fbbf24', '#fb7185', '#a78bfa', '#f472b6', '#f97316'];

  var WEEKDAY_SHORT = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
  var WEEKDAY_FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  var state = Storage.load();
  var currentView = 'today';
  var justCompletedId = null;

  // Modal working values
  var editingId = null;
  var modalEmoji = EMOJIS[0];
  var modalColor = COLORS[0];
  var modalDays = []; // selected weekdays for custom frequency

  // ---------- Small DOM helpers ----------
  function $(sel) { return document.querySelector(sel); }
  function $all(sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); }

  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function genId() {
    return 'h-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
  }

  function todayKey() { return Core.toDateKey(new Date()); }

  function softColor(hex) {
    // 7-char hex -> 8-char with low alpha for tinted backgrounds.
    return /^#[0-9a-f]{6}$/i.test(hex) ? hex + '22' : 'var(--surface-2)';
  }

  function persist() { Storage.save(state); }

  function findHabit(id) {
    return state.habits.filter(function (h) { return h.id === id; })[0];
  }

  function sortedHabits(archived) {
    return state.habits
      .filter(function (h) { return !!h.archived === !!archived; })
      .sort(function (a, b) { return (a.order || 0) - (b.order || 0); });
  }

  function scheduleLabel(habit) {
    var f = habit.frequency || [];
    if (f.length === 0 || f.length >= 7) return 'Every day';
    var sorted = f.slice().sort(function (a, b) { return a - b; });
    if (sorted.join() === '1,2,3,4,5') return 'Weekdays';
    if (sorted.join() === '0,6') return 'Weekends';
    var names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    return sorted.map(function (d) { return names[d]; }).join(', ');
  }

  // ---------- Toast ----------
  var toastTimer = null;
  function toast(msg) {
    var el = $('#toast');
    el.textContent = msg;
    el.hidden = false;
    requestAnimationFrame(function () { el.classList.add('show'); });
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.classList.remove('show');
      setTimeout(function () { el.hidden = true; }, 250);
    }, 2200);
  }

  // ---------- Theme ----------
  function resolveTheme() {
    if (state.theme === 'light' || state.theme === 'dark') return state.theme;
    var prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    return prefersDark ? 'dark' : 'light';
  }

  function applyTheme() {
    var resolved = resolveTheme();
    document.documentElement.setAttribute('data-theme', resolved);
    $('#themeBtn').textContent = resolved === 'dark' ? '☀️' : '🌙';
  }

  function toggleTheme() {
    state.theme = resolveTheme() === 'dark' ? 'light' : 'dark';
    persist();
    applyTheme();
  }

  // ---------- Completions ----------
  function toggleCompletion(habitId) {
    var key = todayKey();
    if (!state.completions[habitId]) state.completions[habitId] = {};
    var bucket = state.completions[habitId];
    if (bucket[key]) {
      delete bucket[key];
    } else {
      bucket[key] = true;
      justCompletedId = habitId;
    }
    persist();
    render();
  }

  // ---------- View switching ----------
  function setView(view) {
    currentView = view;
    $all('.view').forEach(function (v) { v.hidden = v.getAttribute('data-view') !== view; });
    $all('.tab').forEach(function (t) {
      var active = t.getAttribute('data-view-btn') === view;
      t.classList.toggle('active', active);
      t.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // ---------- Rendering ----------
  function render() {
    renderHeader();
    renderToday();
    renderHabits();
    renderStats();
  }

  function renderHeader() {
    var now = new Date();
    $('#todayLabel').textContent = now.toLocaleDateString(undefined, {
      weekday: 'long', day: 'numeric', month: 'long'
    });
  }

  function renderToday() {
    var now = new Date();
    var summary = Core.todaySummary(state.habits, state.completions, now);

    // Progress ring
    var offset = RING_CIRCUMFERENCE * (1 - summary.percent / 100);
    $('#ringValue').style.strokeDashoffset = String(offset);
    $('#ringPercent').textContent = summary.percent + '%';
    $('#ringCaption').textContent = summary.done + ' / ' + summary.total + ' done';

    // Greeting + summary line
    var hour = now.getHours();
    var greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
    $('#greeting').textContent = greet + ' 👋';
    var summaryText = $('#summaryText');
    if (summary.total === 0) {
      summaryText.textContent = 'No habits scheduled for today.';
    } else if (summary.remaining === 0) {
      summaryText.textContent = 'All done for today — nice work! 🎉';
    } else {
      summaryText.textContent = summary.remaining + ' habit' +
        (summary.remaining === 1 ? '' : 's') + ' left to go.';
    }

    var due = Core.habitsForDay(state.habits, now);
    var list = $('#todayList');
    var empty = $('#todayEmpty');

    if (due.length === 0) {
      list.innerHTML = '';
      empty.hidden = false;
      return;
    }
    empty.hidden = true;

    list.innerHTML = due.map(function (h) {
      var done = Core.isCompletedOn(state.completions, h.id, now);
      var streak = Core.currentStreak(h, state.completions, now);
      var streakText = streak > 0
        ? '🔥 ' + streak + ' day' + (streak === 1 ? '' : 's') + ' streak'
        : 'Start your streak today';
      return '' +
        '<div class="habit-card ' + (done ? 'done' : '') + '" ' +
        'style="--habit-color:' + h.color + ';--habit-soft:' + softColor(h.color) + '">' +
          '<div class="habit-emoji">' + escapeHtml(h.emoji) + '</div>' +
          '<div class="habit-meta">' +
            '<div class="habit-name">' + escapeHtml(h.name) + '</div>' +
            '<div class="habit-streak">' + streakText + '</div>' +
          '</div>' +
          '<button class="check-btn" data-action="toggle" data-id="' + h.id + '" ' +
            'aria-label="Toggle ' + escapeHtml(h.name) + '">✓</button>' +
        '</div>';
    }).join('');

    // Replay the pop animation on a freshly-completed habit.
    if (justCompletedId) {
      var btn = list.querySelector('.check-btn[data-id="' + justCompletedId + '"]');
      if (btn) { btn.classList.add('pop'); }
      justCompletedId = null;
    }
  }

  function miniWeek(habit) {
    var now = new Date();
    var cells = '';
    for (var i = 6; i >= 0; i--) {
      var day = Core.addDays(now, -i);
      var scheduled = Core.isScheduledOn(habit, day);
      var done = Core.isCompletedOn(state.completions, habit.id, day);
      var cls = 'mini-day' + (done ? ' done' : '') + (!scheduled ? ' off' : '');
      cells += '<span class="' + cls + '"></span>';
    }
    return '<div class="mini-week">' + cells + '</div>';
  }

  function renderHabits() {
    var active = sortedHabits(false);
    var list = $('#habitsList');
    var empty = $('#habitsEmpty');

    if (active.length === 0) {
      list.innerHTML = '';
      empty.hidden = false;
    } else {
      empty.hidden = true;
      list.innerHTML = active.map(function (h) {
        var streak = Core.currentStreak(h, state.completions, new Date());
        return '' +
          '<div class="manage-card" style="--habit-color:' + h.color + ';--habit-soft:' + softColor(h.color) + '">' +
            '<div class="habit-emoji">' + escapeHtml(h.emoji) + '</div>' +
            '<div class="habit-meta" data-action="edit" data-id="' + h.id + '" style="cursor:pointer">' +
              '<div class="habit-name">' + escapeHtml(h.name) + '</div>' +
              '<div class="habit-streak">' + escapeHtml(scheduleLabel(h)) +
                (streak > 0 ? ' · 🔥 ' + streak : '') + '</div>' +
              miniWeek(h) +
            '</div>' +
            '<div class="manage-actions">' +
              '<button class="icon-btn" data-action="edit" data-id="' + h.id + '" title="Edit" aria-label="Edit">✏️</button>' +
              '<button class="icon-btn" data-action="archive" data-id="' + h.id + '" title="Archive" aria-label="Archive">📦</button>' +
            '</div>' +
          '</div>';
      }).join('');
    }

    // Archived
    var archived = sortedHabits(true);
    var wrap = $('#archivedWrap');
    var archivedList = $('#archivedList');
    if (archived.length === 0) {
      wrap.hidden = true;
      archivedList.innerHTML = '';
    } else {
      wrap.hidden = false;
      archivedList.innerHTML = archived.map(function (h) {
        return '' +
          '<div class="manage-card" style="--habit-color:' + h.color + '">' +
            '<div class="habit-emoji">' + escapeHtml(h.emoji) + '</div>' +
            '<div class="habit-meta">' +
              '<div class="habit-name">' + escapeHtml(h.name) + '</div>' +
              '<div class="habit-streak">' + escapeHtml(scheduleLabel(h)) + '</div>' +
            '</div>' +
            '<div class="manage-actions">' +
              '<button class="icon-btn" data-action="unarchive" data-id="' + h.id + '" title="Restore" aria-label="Restore">♻️</button>' +
              '<button class="icon-btn" data-action="delete" data-id="' + h.id + '" title="Delete" aria-label="Delete">🗑️</button>' +
            '</div>' +
          '</div>';
      }).join('');
    }
  }

  function renderStats() {
    var active = sortedHabits(false);
    var cards = $('#statCards');
    var heatmaps = $('#heatmaps');
    var empty = $('#statsEmpty');

    if (active.length === 0) {
      cards.innerHTML = '';
      heatmaps.innerHTML = '';
      empty.hidden = false;
      $('.section-title').hidden = true;
      return;
    }
    empty.hidden = true;
    $('.section-title').hidden = false;

    var now = new Date();
    var summary = Core.todaySummary(state.habits, state.completions, now);
    var bestStreak = 0;
    var totalChecks = 0;
    var rateSum = 0;
    var from30 = Core.addDays(now, -29);

    active.forEach(function (h) {
      bestStreak = Math.max(bestStreak, Core.currentStreak(h, state.completions, now));
      totalChecks += Core.totalCompletions(state.completions, h.id);
      rateSum += Core.completionRate(h, state.completions, from30, now);
    });
    var avgRate = Math.round(rateSum / active.length);

    var statData = [
      { value: summary.done + '/' + summary.total, label: 'Done today' },
      { value: '🔥 ' + bestStreak, label: 'Best active streak' },
      { value: avgRate + '%', label: '30-day completion' },
      { value: String(totalChecks), label: 'Total check-ins' }
    ];
    cards.innerHTML = statData.map(function (s) {
      return '<div class="stat-card"><div class="stat-value">' + s.value +
        '</div><div class="stat-label">' + s.label + '</div></div>';
    }).join('');

    // Heatmaps (last 13 weeks, aligned so each row is a weekday).
    var todayStart = Core.startOfDay(now);
    var start = Core.addDays(todayStart, -90);
    start = Core.addDays(start, -start.getDay()); // back up to Sunday
    var totalDays = Core.dayDiff(todayStart, start) + 1;

    heatmaps.innerHTML = active.map(function (h) {
      var rate = Core.completionRate(h, state.completions, Core.addDays(now, -90), now);
      var cells = '';
      for (var i = 0; i < totalDays; i++) {
        var day = Core.addDays(start, i);
        var scheduled = Core.isScheduledOn(h, day);
        var done = Core.isCompletedOn(state.completions, h.id, day);
        var isToday = Core.toDateKey(day) === todayKey();
        var cls = 'heat-cell' + (done ? ' done' : '') + (!scheduled ? ' off' : '') + (isToday ? ' today' : '');
        var title = Core.toDateKey(day) + (done ? ' · done' : scheduled ? '' : ' · not scheduled');
        cells += '<div class="' + cls + '" title="' + title + '"></div>';
      }
      return '' +
        '<div class="heatmap-card" style="--habit-color:' + h.color + '">' +
          '<div class="heatmap-card-head">' +
            '<span class="emoji">' + escapeHtml(h.emoji) + '</span>' +
            '<span class="name">' + escapeHtml(h.name) + '</span>' +
            '<span class="rate">' + rate + '% · 90d</span>' +
          '</div>' +
          '<div class="heatmap">' + cells + '</div>' +
        '</div>';
    }).join('');
  }

  // ---------- Modal ----------
  function buildEmojiPicker() {
    $('#emojiPicker').innerHTML = EMOJIS.map(function (e) {
      return '<button type="button" class="emoji-option' + (e === modalEmoji ? ' selected' : '') +
        '" data-emoji="' + e + '">' + e + '</button>';
    }).join('');
  }

  function buildColorPicker() {
    $('#colorPicker').innerHTML = COLORS.map(function (c) {
      return '<button type="button" class="color-option' + (c === modalColor ? ' selected' : '') +
        '" data-color="' + c + '" style="background:' + c + ';color:' + c + '"></button>';
    }).join('');
  }

  function buildWeekdayPicker() {
    $('#weekdayPicker').innerHTML = WEEKDAY_SHORT.map(function (d, i) {
      return '<button type="button" class="weekday-btn' + (modalDays.indexOf(i) !== -1 ? ' on' : '') +
        '" data-day="' + i + '" title="' + WEEKDAY_FULL[i] + '">' + d + '</button>';
    }).join('');
  }

  function setFreqMode(mode) {
    $('#weekdayPicker').hidden = mode !== 'custom';
    $all('input[name="freqMode"]').forEach(function (r) { r.checked = r.value === mode; });
  }

  function openModal(habit) {
    editingId = habit ? habit.id : null;
    $('#modalTitle').textContent = habit ? 'Edit habit' : 'New habit';
    $('#habitName').value = habit ? habit.name : '';
    modalEmoji = habit ? habit.emoji : EMOJIS[0];
    modalColor = habit ? habit.color : COLORS[Math.floor(Math.random() * COLORS.length)];

    var custom = habit && habit.frequency && habit.frequency.length > 0 && habit.frequency.length < 7;
    modalDays = custom ? habit.frequency.slice() : [];
    setFreqMode(custom ? 'custom' : 'daily');

    buildEmojiPicker();
    buildColorPicker();
    buildWeekdayPicker();

    $('#deleteHabitBtn').hidden = !habit;
    $('#modalBackdrop').hidden = false;
    setTimeout(function () { $('#habitName').focus(); }, 50);
  }

  function closeModal() {
    $('#modalBackdrop').hidden = true;
  }

  function saveHabit(e) {
    e.preventDefault();
    var name = $('#habitName').value.trim();
    if (!name) { $('#habitName').focus(); return; }

    var mode = ($('input[name="freqMode"]:checked') || {}).value || 'daily';
    var frequency = mode === 'custom' && modalDays.length > 0 ? modalDays.slice().sort() : [];

    if (editingId) {
      var h = findHabit(editingId);
      if (h) {
        h.name = name;
        h.emoji = modalEmoji;
        h.color = modalColor;
        h.frequency = frequency;
      }
      toast('Habit updated');
    } else {
      var maxOrder = state.habits.reduce(function (m, x) { return Math.max(m, x.order || 0); }, 0);
      state.habits.push({
        id: genId(),
        name: name,
        emoji: modalEmoji,
        color: modalColor,
        frequency: frequency,
        createdAt: todayKey(),
        archived: false,
        order: maxOrder + 1
      });
      toast('Habit created 🎉');
    }
    persist();
    closeModal();
    render();
  }

  function archiveHabit(id, archived) {
    var h = findHabit(id);
    if (!h) return;
    h.archived = archived;
    persist();
    render();
    toast(archived ? 'Habit archived' : 'Habit restored');
  }

  function deleteHabit(id) {
    var h = findHabit(id);
    if (!h) return;
    if (!window.confirm('Delete "' + h.name + '"? This also removes its history and cannot be undone.')) return;
    state.habits = state.habits.filter(function (x) { return x.id !== id; });
    delete state.completions[id];
    persist();
    closeModal();
    render();
    toast('Habit deleted');
  }

  // ---------- Export / import ----------
  function exportData() {
    var blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'habito-backup-' + todayKey() + '.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast('Backup exported');
  }

  function importData(file) {
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var parsed = JSON.parse(reader.result);
        if (!parsed || !Array.isArray(parsed.habits)) throw new Error('Invalid file');
        if (!window.confirm('Importing will replace your current habits and history. Continue?')) return;
        state = Storage.normalize(parsed);
        persist();
        applyTheme();
        render();
        toast('Data imported');
      } catch (err) {
        toast('Could not import that file');
      }
    };
    reader.readAsText(file);
  }

  // ---------- Event wiring ----------
  function onMainClick(e) {
    var addBtn = e.target.closest('[data-add-habit]');
    if (addBtn) { openModal(null); return; }

    var actionEl = e.target.closest('[data-action]');
    if (!actionEl) return;
    var action = actionEl.getAttribute('data-action');
    var id = actionEl.getAttribute('data-id');

    if (action === 'toggle') toggleCompletion(id);
    else if (action === 'edit') openModal(findHabit(id));
    else if (action === 'archive') archiveHabit(id, true);
    else if (action === 'unarchive') archiveHabit(id, false);
    else if (action === 'delete') deleteHabit(id);
  }

  function onModalClick(e) {
    var emojiBtn = e.target.closest('.emoji-option');
    if (emojiBtn) {
      modalEmoji = emojiBtn.getAttribute('data-emoji');
      buildEmojiPicker();
      return;
    }
    var colorBtn = e.target.closest('.color-option');
    if (colorBtn) {
      modalColor = colorBtn.getAttribute('data-color');
      buildColorPicker();
      return;
    }
    var dayBtn = e.target.closest('.weekday-btn');
    if (dayBtn) {
      var d = Number(dayBtn.getAttribute('data-day'));
      var idx = modalDays.indexOf(d);
      if (idx === -1) modalDays.push(d); else modalDays.splice(idx, 1);
      buildWeekdayPicker();
      return;
    }
  }

  function init() {
    applyTheme();
    render();

    // Tabs
    $all('.tab').forEach(function (t) {
      t.addEventListener('click', function () { setView(t.getAttribute('data-view-btn')); });
    });

    // Delegated clicks inside main content (cards, add buttons, actions)
    $('.app-main').addEventListener('click', onMainClick);

    // Header actions
    $('#themeBtn').addEventListener('click', toggleTheme);
    $('#exportBtn').addEventListener('click', exportData);
    $('#importBtn').addEventListener('click', function () { $('#importFile').click(); });
    $('#importFile').addEventListener('change', function (e) {
      if (e.target.files && e.target.files[0]) importData(e.target.files[0]);
      e.target.value = '';
    });

    // Modal
    $('#modalClose').addEventListener('click', closeModal);
    $('#cancelBtn').addEventListener('click', closeModal);
    $('#habitForm').addEventListener('submit', saveHabit);
    $('#deleteHabitBtn').addEventListener('click', function () { if (editingId) deleteHabit(editingId); });
    $('#modalBackdrop').addEventListener('click', function (e) {
      if (e.target === $('#modalBackdrop')) closeModal();
    });
    $('.modal').addEventListener('click', onModalClick);
    $all('input[name="freqMode"]').forEach(function (r) {
      r.addEventListener('change', function () { setFreqMode(r.value); });
    });

    // Keyboard: Esc closes the modal
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !$('#modalBackdrop').hidden) closeModal();
    });

    // React to OS theme changes when in "system" mode
    if (window.matchMedia) {
      window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function () {
        if (state.theme === 'system') applyTheme();
      });
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
