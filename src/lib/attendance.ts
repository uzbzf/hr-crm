/**
 * Tashkent (Asia/Tashkent, UTC+5) work-schedule helpers.
 * Workday starts at 09:00; grace period ends at 09:05 inclusive.
 * Check-in at 09:06 or later is marked as late.
 */

export const STUDIO_TIMEZONE = 'Asia/Tashkent';
export const WORK_START_HOUR = 9;
export const WORK_START_MINUTE = 0;
export const GRACE_MINUTES = 5;

export function getTashkentParts(date: Date = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: STUDIO_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  const parts = formatter.formatToParts(date);
  const map: Record<string, string> = {};
  for (const p of parts) {
    map[p.type] = p.value;
  }

  const hour = Number(map.hour === '24' ? '0' : map.hour);
  const minute = Number(map.minute);
  const second = Number(map.second);
  const workDate = `${map.year}-${map.month}-${map.day}`;
  const timeText = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;

  return { workDate, hour, minute, second, timeText };
}

export function evaluateLateness(date: Date = new Date()): {
  isLate: boolean;
  lateMinutes: number;
  workDate: string;
  timeText: string;
} {
  const { workDate, hour, minute, timeText } = getTashkentParts(date);
  const currentTotalMinutes = hour * 60 + minute;
  const startTotalMinutes = WORK_START_HOUR * 60 + WORK_START_MINUTE;
  const graceEndMinutes = startTotalMinutes + GRACE_MINUTES;

  if (currentTotalMinutes > graceEndMinutes) {
    return {
      isLate: true,
      lateMinutes: currentTotalMinutes - startTotalMinutes,
      workDate,
      timeText,
    };
  }

  return {
    isLate: false,
    lateMinutes: 0,
    workDate,
    timeText,
  };
}

export function isPastGraceTime(date: Date = new Date()): boolean {
  const { hour, minute } = getTashkentParts(date);
  const currentTotalMinutes = hour * 60 + minute;
  return currentTotalMinutes > WORK_START_HOUR * 60 + WORK_START_MINUTE + GRACE_MINUTES;
}

export function formatTimeInTashkent(isoString: string | null): string {
  if (!isoString) return '—';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '—';
  return getTashkentParts(d).timeText;
}
