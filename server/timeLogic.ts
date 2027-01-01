import { config } from './config.ts';

function isNightHour(date: Date, nightStart: number, nightEnd: number): boolean {
  const hour = date.getHours();
  if (nightStart > nightEnd) {
    return hour >= nightStart || hour < nightEnd;
  }
  return hour >= nightStart && hour < nightEnd;
}

function advanceOutOfNightPause(date: Date, nightStart: number, nightEnd: number): Date {
  const result = new Date(date.getTime());
  if (!isNightHour(result, nightStart, nightEnd)) {
    return result;
  }
  if (result.getHours() >= nightStart) {
    result.setDate(result.getDate() + 1);
  }
  result.setHours(nightEnd, 0, 0, 0);
  return result;
}

/**
 * Adds daytime minutes while pausing the countdown during night pause (default 21:00 to 08:00).
 */
export function addDaytimeMinutes(
  startDate: Date,
  minutesToAdd: number,
  nightStart = config.deadlines.nightPauseStartHour,
  nightEnd = config.deadlines.nightPauseEndHour
): Date {
  let cursor = advanceOutOfNightPause(startDate, nightStart, nightEnd);
  let remaining = Math.max(0, Math.round(minutesToAdd));

  let safety = 0;
  while (remaining > 0 && safety < 30) {
    safety += 1;
    const endOfDayWindow = new Date(cursor.getTime());
    endOfDayWindow.setHours(nightStart, 0, 0, 0);
    if (endOfDayWindow <= cursor) {
      endOfDayWindow.setDate(endOfDayWindow.getDate() + 1);
    }
    const availableMinutes = Math.floor((endOfDayWindow.getTime() - cursor.getTime()) / 60000);
    if (remaining <= availableMinutes) {
      cursor = new Date(cursor.getTime() + remaining * 60000);
      remaining = 0;
    } else {
      remaining -= availableMinutes;
      const nextMorning = new Date(endOfDayWindow.getTime());
      nextMorning.setDate(nextMorning.getDate() + (nightStart > nightEnd ? 1 : 0));
      nextMorning.setHours(nightEnd, 0, 0, 0);
      cursor = nextMorning;
    }
  }
  return cursor;
}

/**
 * Calculates elapsed daytime minutes between two dates, skipping night pause.
 */
export function getElapsedDaytimeMinutes(
  startDate: Date,
  endDate: Date,
  nightStart = config.deadlines.nightPauseStartHour,
  nightEnd = config.deadlines.nightPauseEndHour
): number {
  if (endDate <= startDate) return 0;
  let cursor = advanceOutOfNightPause(startDate, nightStart, nightEnd);
  let total = 0;
  let safety = 0;
  while (cursor < endDate && safety < 30) {
    safety += 1;
    const endOfDayWindow = new Date(cursor.getTime());
    endOfDayWindow.setHours(nightStart, 0, 0, 0);
    if (endOfDayWindow <= cursor) {
      endOfDayWindow.setDate(endOfDayWindow.getDate() + 1);
    }
    const segmentEnd = endDate < endOfDayWindow ? endDate : endOfDayWindow;
    if (segmentEnd > cursor) {
      total += Math.floor((segmentEnd.getTime() - cursor.getTime()) / 60000);
    }
    if (segmentEnd >= endDate) break;
    const nextMorning = new Date(endOfDayWindow.getTime());
    nextMorning.setDate(nextMorning.getDate() + (nightStart > nightEnd ? 1 : 0));
    nextMorning.setHours(nightEnd, 0, 0, 0);
    cursor = nextMorning;
  }
  return total;
}

/**
 * Dynamic owner confirmation limit:
 * - Check-in today or tomorrow (within ~24h / <= 1 calendar day): 3h daytime, reminder after 1h.
 * - Check-in in 2 or more days: 6h daytime, reminder after 2h.
 */
export function calculateOwnerDeadlines(now: Date, dateFromStr: string): {
  expiresAt: Date;
  reminderAfterMinutes: number;
  hoursAllowed: number;
  isUrgent: boolean;
} {
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const parts = dateFromStr.slice(0, 10).split('-').map(Number);
  const checkInMidnight = new Date(parts[0], parts[1] - 1, parts[2]);
  const diffDays = Math.round(
    (checkInMidnight.getTime() - todayMidnight.getTime()) / (1000 * 60 * 60 * 24)
  );
  const isUrgent = diffDays <= 1;
  const hoursAllowed = isUrgent
    ? config.deadlines.ownerUrgentHours
    : config.deadlines.ownerStandardHours;
  const reminderHours = isUrgent
    ? config.deadlines.ownerUrgentReminderHours
    : config.deadlines.ownerStandardReminderHours;

  return {
    expiresAt: addDaytimeMinutes(now, hoursAllowed * 60),
    reminderAfterMinutes: reminderHours * 60,
    hoursAllowed,
    isUrgent,
  };
}

/**
 * Guest QR payment limit:
 * - If owner confirms after 21:00 (or before 08:00), deadline is automatically 10:00 next morning.
 * - Otherwise 3 hours of daytime with night pause skipped.
 */
export function calculatePaymentDeadline(confirmedAt: Date): Date {
  const { nightPauseStartHour, nightPauseEndHour, guestPaymentHours, guestNightConfirmHour } =
    config.deadlines;
  const hour = confirmedAt.getHours();
  if (hour >= nightPauseStartHour) {
    const nextMorning = new Date(confirmedAt.getTime());
    nextMorning.setDate(nextMorning.getDate() + 1);
    nextMorning.setHours(guestNightConfirmHour, 0, 0, 0);
    return nextMorning;
  }
  if (hour < nightPauseEndHour) {
    const sameMorning = new Date(confirmedAt.getTime());
    sameMorning.setHours(guestNightConfirmHour, 0, 0, 0);
    return sameMorning;
  }
  return addDaytimeMinutes(confirmedAt, guestPaymentHours * 60);
}
