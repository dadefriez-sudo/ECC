import test from 'node:test';
import assert from 'node:assert/strict';
import {
  loadDismissed,
  isGoalReminderDismissed,
  dismissGoalReminder,
  undismissGoalReminder,
  goalReminderId,
} from '../src/data/reminderDismiss.js';

const makeStorage = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
};

test('dismissing one time leaves the goal\'s other times alone', () => {
  const s = makeStorage();
  dismissGoalReminder('g1', '01:30', '2026-12-03', s);
  assert.equal(isGoalReminderDismissed('g1', '01:30', '2026-12-03', s), true);
  assert.equal(isGoalReminderDismissed('g1', '01:45', '2026-12-03', s), false);
  assert.equal(isGoalReminderDismissed('g2', '01:30', '2026-12-03', s), false);
});

test('it is back tomorrow: a new day starts with nothing dismissed', () => {
  const s = makeStorage();
  dismissGoalReminder('g1', '01:30', '2026-12-03', s);
  assert.equal(isGoalReminderDismissed('g1', '01:30', '2026-12-04', s), false);
  assert.equal(loadDismissed('2026-12-04', s).size, 0);
});

test('several can be dismissed, and undo brings one back', () => {
  const s = makeStorage();
  dismissGoalReminder('g1', '01:30', '2026-12-03', s);
  dismissGoalReminder('g1', '01:45', '2026-12-03', s);
  undismissGoalReminder('g1', '01:30', '2026-12-03', s);
  assert.deepEqual([...loadDismissed('2026-12-03', s)], [goalReminderId('g1', '01:45')]);
});

test('unreadable or missing storage means nothing is dismissed, and never throws', () => {
  assert.equal(isGoalReminderDismissed('g1', '01:30', '2026-12-03', makeStorage({ 'keystone.dismissedReminders': '{bad' })), false);
  assert.equal(isGoalReminderDismissed('g1', '01:30', '2026-12-03', null), false);
  assert.doesNotThrow(() => dismissGoalReminder('g1', '01:30', '2026-12-03', null));
});
