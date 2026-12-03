// "Check off" a goal reminder from Home's Important reminders: it logs one toward
// the goal and hides just that reminder time for the rest of today. The same time
// of day comes back tomorrow, and the goal's other times today stay put.
//
// Stored per device, for today only (a new day starts clean), under its own key
// so it never travels with synced data. Both the Home list and the notification
// scheduler read it, so a dismissed reminder also stops its pending alert.
import { todayISO } from './helpers.js';

const KEY = 'keystone.dismissedReminders';

export const goalReminderId = (goalId, time) => `${goalId}:${time}`;

function defaultStorage() {
  try {
    return globalThis.localStorage || null;
  } catch {
    return null;
  }
}

function read(storage, day) {
  try {
    const raw = JSON.parse(storage?.getItem(KEY) || 'null');
    if (raw && raw.day === day && Array.isArray(raw.ids)) return new Set(raw.ids);
  } catch {
    /* unreadable: treat as nothing dismissed */
  }
  return new Set();
}

function write(storage, day, ids) {
  try {
    storage?.setItem(KEY, JSON.stringify({ day, ids: [...ids] }));
  } catch {
    /* storage full or unavailable: the reminder just reappears */
  }
}

export function loadDismissed(day = todayISO(), storage = defaultStorage()) {
  return read(storage, day);
}

export function isGoalReminderDismissed(goalId, time, day = todayISO(), storage = defaultStorage()) {
  return read(storage, day).has(goalReminderId(goalId, time));
}

export function dismissGoalReminder(goalId, time, day = todayISO(), storage = defaultStorage()) {
  const ids = read(storage, day);
  ids.add(goalReminderId(goalId, time));
  write(storage, day, ids);
}

export function undismissGoalReminder(goalId, time, day = todayISO(), storage = defaultStorage()) {
  const ids = read(storage, day);
  ids.delete(goalReminderId(goalId, time));
  write(storage, day, ids);
}
