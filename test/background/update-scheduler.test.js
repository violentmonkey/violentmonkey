import { decide, UPDATE_START_DELAY } from '@/background/utils/update-scheduler';

const CRON = '0 12 * * *';
const CHECK_DURATION = 5e3;
const MAX_WAKEUPS = 50; // stops a runaway loop
const at = (day, hour, minute = 0) => new Date(2026, 0, day, hour, minute).getTime();

/** Runs the scheduler on a simulated clock, which jumps straight to each requested wake-up */
function simulate({ cron = CRON, from, until, lastUpdate, checkFails }) {
  const checks = [];
  let event = 'start';
  let now = from;
  let wakeups = 0;
  while (wakeups < MAX_WAKEUPS) {
    const { check, wakeAt } = decide(event, { cron, lastUpdate, now });
    if (check) {
      checks.push(now);
      now += CHECK_DURATION;
      if (!checkFails) lastUpdate = now;
      event = 'checked';
    } else if (wakeAt < until) {
      now = Math.max(now, wakeAt);
      wakeups += 1;
      event = 'alarm';
    } else {
      break;
    }
  }
  return { checks, wakeups };
}

const from = at(10, 15);
const until = at(13, 15);
const daily = [at(11, 12), at(12, 12), at(13, 12)];

test('an overdue check runs once after startup, then follows the schedule', () => {
  expect(simulate({ from, until, lastUpdate: at(8, 12) })).toEqual({
    checks: [from + UPDATE_START_DELAY, ...daily],
    wakeups: 4,
  });
});

test.each([
  ['up to date', { lastUpdate: at(10, 12, 1) }],
  ['never checked', { lastUpdate: 0 }],
])('no catch-up when %s', (_, opts) => {
  expect(simulate({ from, until, ...opts })).toEqual({ checks: daily, wakeups: 3 });
});

test('a failed check waits for the next occurrence', () => {
  expect(simulate({ from, until, lastUpdate: at(8, 12), checkFails: true })).toEqual({
    checks: [from + UPDATE_START_DELAY, ...daily],
    wakeups: 4,
  });
});

test('does nothing when disabled', () => {
  expect(simulate({ cron: '', from, until, lastUpdate: at(8, 12) }))
    .toEqual({ checks: [], wakeups: 0 });
});

test('a stale alarm reschedules without checking', () => {
  expect(decide('alarm', { cron: CRON, lastUpdate: at(10, 12, 1), now: from }))
    .toEqual({ wakeAt: daily[0] });
});

test('a timer that fired too early reschedules without checking', () => {
  const state = { cron: CRON, lastUpdate: 0, scheduledAt: daily[0] };
  expect(decide('alarm', { ...state, now: from })).toEqual({ wakeAt: daily[0] });
  expect(decide('alarm', { ...state, now: daily[0] - 500 })).toEqual({ check: true });
});
