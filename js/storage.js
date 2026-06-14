/*
 * storage.js
 * Thin wrapper around localStorage that loads/saves the whole app state as one
 * JSON blob, with seed data for first-time users and safe fallbacks if storage
 * is unavailable (e.g. private mode) or corrupted.
 */
(function (global) {
  'use strict';

  var STORAGE_KEY = 'habit-tracker:v1';
  var Core = global.HabitsCore;

  function defaultState() {
    var today = Core ? Core.toDateKey(new Date()) : new Date().toISOString().slice(0, 10);
    return {
      version: 1,
      theme: 'system',
      habits: [
        seedHabit('Drink water', '💧', '#38bdf8', [], today),
        seedHabit('Read 20 minutes', '📚', '#a78bfa', [], today),
        seedHabit('Exercise', '🏃', '#fb7185', [1, 2, 3, 4, 5], today),
        seedHabit('Meditate', '🧘', '#34d399', [], today)
      ],
      completions: {}
    };
  }

  var seedCounter = 0;
  function seedHabit(name, emoji, color, frequency, createdAt) {
    seedCounter++;
    return {
      id: 'seed-' + seedCounter + '-' + Math.random().toString(36).slice(2, 8),
      name: name,
      emoji: emoji,
      color: color,
      frequency: frequency,
      createdAt: createdAt,
      archived: false,
      order: seedCounter
    };
  }

  function isStorageAvailable() {
    try {
      var k = '__ht_test__';
      global.localStorage.setItem(k, '1');
      global.localStorage.removeItem(k);
      return true;
    } catch (e) {
      return false;
    }
  }

  var available = isStorageAvailable();
  var memoryFallback = null; // used when localStorage is blocked

  function normalize(state) {
    if (!state || typeof state !== 'object') return defaultState();
    if (!Array.isArray(state.habits)) state.habits = [];
    if (!state.completions || typeof state.completions !== 'object') state.completions = {};
    if (!state.theme) state.theme = 'system';
    state.habits.forEach(function (h, i) {
      if (!Array.isArray(h.frequency)) h.frequency = [];
      if (typeof h.order !== 'number') h.order = i;
      if (typeof h.archived !== 'boolean') h.archived = false;
    });
    return state;
  }

  function load() {
    if (!available) {
      return memoryFallback || (memoryFallback = defaultState());
    }
    try {
      var raw = global.localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        var seeded = defaultState();
        save(seeded);
        return seeded;
      }
      return normalize(JSON.parse(raw));
    } catch (e) {
      console.warn('Failed to read saved data, starting fresh.', e);
      return defaultState();
    }
  }

  function save(state) {
    if (!available) {
      memoryFallback = state;
      return false;
    }
    try {
      global.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      return true;
    } catch (e) {
      console.warn('Failed to save data.', e);
      return false;
    }
  }

  function clearAll() {
    if (available) {
      try { global.localStorage.removeItem(STORAGE_KEY); } catch (e) {}
    }
    memoryFallback = null;
  }

  global.HabitStorage = {
    STORAGE_KEY: STORAGE_KEY,
    available: available,
    load: load,
    save: save,
    clearAll: clearAll,
    defaultState: defaultState,
    normalize: normalize
  };
})(typeof window !== 'undefined' ? window : globalThis);
