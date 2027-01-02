import { getMissedCronTime, getNextCronTime } from '@/common/cron';

/** Delay before catching up on an occurrence missed while the browser was off or asleep */
export const UPDATE_START_DELAY = 20e3;
/** Timers may fire slightly early */
const TIMER_TOLERANCE = 1000;

/**
 * Makes all the scheduling decisions of auto-update. Must stay pure: no clock, options, or alarms.
 * @param {'start' | 'alarm' | 'checked'} event
 * - start: the background script started or the schedule was changed
 * - alarm: the alarm/timer fired
 * - checked: an update check has just ended, successfully or not
 * @param {Object} state
 * @param {string} state.cron - empty when auto-update is disabled
 * @param {number} state.lastUpdate - 0 if never checked
 * @param {number} state.now
 * @param {number} [state.scheduledAt] - target time of a timer that may fire too early
 * @return {{ check?: true, wakeAt?: number }} empty when there's nothing to do
 */
export function decide(event, { cron, lastUpdate, now, scheduledAt }) {
  if (!cron) return {};
  const missed = getMissedCronTime(cron, lastUpdate, now);
  const isEarly = scheduledAt > now + TIMER_TOLERANCE;
  // A stale or duplicated alarm reschedules instead of re-checking, but only
  // when there is a previous check time to compare against.
  if (event === 'alarm' && !isEarly && (missed || !lastUpdate)) {
    return { check: true };
  }
  return {
    // A failed check doesn't update `lastUpdate`, so its occurrence still looks missed,
    // but it must wait for the next one instead of retrying in a loop.
    wakeAt: missed && event !== 'checked'
      ? now + UPDATE_START_DELAY
      : getNextCronTime(cron, now, event === 'start'),
  };
}
