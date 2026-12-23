import { getDb } from './db';
import { formatTimeInTashkent } from './attendance';
import type { Locale } from './i18n';

export interface LeaveInterval {
  leftAt: string;
  returnedAt: string | null;
}

export interface DailyReportRow {
  workDate: string;
  employeeId: number;
  employeeName: string;
  checkInTime: string;
  checkOutTime: string;
  lateMinutes: number;
  inOfficeMinutes: number;
  outOfOfficeMinutes: number;
  inOfficeText: string;
  outOfOfficeText: string;
}

export interface SummaryReportRow {
  employeeId: number;
  employeeName: string;
  daysWorked: number;
  lateCount: number;
  inOfficeMinutes: number;
  outOfOfficeMinutes: number;
  inOfficeText: string;
  outOfOfficeText: string;
}

export function formatMinutesHuman(totalMinutes: number, locale: Locale = 'ru'): string {
  const safe = Math.max(0, Math.round(totalMinutes));
  const hours = Math.floor(safe / 60);
  const mins = safe % 60;

  if (locale === 'uz') {
    if (hours > 0 && mins > 0) return `${hours} s ${mins} daq`;
    if (hours > 0) return `${hours} s`;
    return `${mins} daq`;
  }

  if (hours > 0 && mins > 0) return `${hours} ч ${mins} мин`;
  if (hours > 0) return `${hours} ч`;
  return `${mins} мин`;
}

/**
 * Computes exact minutes in office and out of office for one attendance day.
 * Example: checkIn 09:12, lunch 13:00-14:00, checkOut 18:00:
 *   total = 528 min (8 ч 48 мин)
 *   out   = 60 min (1 ч)
 *   in    = 468 min (7 ч 48 мин)
 */
export function calculateDayMinutes(
  checkInAt: string | null,
  checkOutAt: string | null,
  leaves: LeaveInterval[],
  nowMs: number = Date.now()
): { inOfficeMinutes: number; outOfOfficeMinutes: number } {
  if (!checkInAt) {
    return { inOfficeMinutes: 0, outOfOfficeMinutes: 0 };
  }

  const startMs = new Date(checkInAt).getTime();
  const endMs = checkOutAt ? new Date(checkOutAt).getTime() : nowMs;
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    return { inOfficeMinutes: 0, outOfOfficeMinutes: 0 };
  }

  let outMs = 0;
  for (const leave of leaves) {
    const lStart = new Date(leave.leftAt).getTime();
    const lEnd = leave.returnedAt ? new Date(leave.returnedAt).getTime() : endMs;
    if (!Number.isFinite(lStart) || !Number.isFinite(lEnd)) continue;

    // Clamp leave interval strictly within [startMs, endMs]
    const clampedStart = Math.max(startMs, lStart);
    const clampedEnd = Math.min(endMs, lEnd);
    if (clampedEnd > clampedStart) {
      outMs += clampedEnd - clampedStart;
    }
  }

  const totalMinutes = Math.round((endMs - startMs) / 60000);
  const outOfOfficeMinutes = Math.min(totalMinutes, Math.round(outMs / 60000));
  const inOfficeMinutes = Math.max(0, totalMinutes - outOfOfficeMinutes);

  return { inOfficeMinutes, outOfOfficeMinutes };
}

export function buildReportData(
  fromDate: string,
  toDate: string,
  locale: Locale = 'ru'
): {
  fromDate: string;
  toDate: string;
  summary: SummaryReportRow[];
  daily: DailyReportRow[];
} {
  const db = getDb();

  const employees = db
    .prepare("SELECT id, full_name FROM employees WHERE role = 'employee' ORDER BY id ASC")
    .all() as Array<{ id: number; full_name: string }>;

  const attendanceRows = db
    .prepare(
      `SELECT
        a.id,
        a.employee_id,
        e.full_name,
        a.work_date,
        a.check_in_at,
        a.check_out_at,
        a.is_late,
        a.late_minutes
       FROM attendance_days a
       JOIN employees e ON e.id = a.employee_id
       WHERE a.work_date >= ? AND a.work_date <= ?
       ORDER BY a.work_date DESC, e.id ASC`
    )
    .all(fromDate, toDate) as Array<{
    id: number;
    employee_id: number;
    full_name: string;
    work_date: string;
    check_in_at: string | null;
    check_out_at: string | null;
    is_late: number;
    late_minutes: number;
  }>;

  const leaveRows = db
    .prepare(
      `SELECT employee_id, work_date, left_at, returned_at
       FROM leave_events
       WHERE work_date >= ? AND work_date <= ?`
    )
    .all(fromDate, toDate) as Array<{
    employee_id: number;
    work_date: string;
    left_at: string;
    returned_at: string | null;
  }>;

  const leavesByKey = new Map<string, LeaveInterval[]>();
  for (const lv of leaveRows) {
    const key = `${lv.employee_id}_${lv.work_date}`;
    const list = leavesByKey.get(key) || [];
    list.push({ leftAt: lv.left_at, returnedAt: lv.returned_at });
    leavesByKey.set(key, list);
  }

  const summaryMap = new Map<
    number,
    {
      employeeId: number;
      employeeName: string;
      daysWorked: number;
      lateCount: number;
      inOfficeMinutes: number;
      outOfOfficeMinutes: number;
    }
  >();

  for (const emp of employees) {
    summaryMap.set(emp.id, {
      employeeId: emp.id,
      employeeName: emp.full_name,
      daysWorked: 0,
      lateCount: 0,
      inOfficeMinutes: 0,
      outOfOfficeMinutes: 0,
    });
  }

  const daily: DailyReportRow[] = [];

  for (const row of attendanceRows) {
    const key = `${row.employee_id}_${row.work_date}`;
    const leaves = leavesByKey.get(key) || [];
    const { inOfficeMinutes, outOfOfficeMinutes } = calculateDayMinutes(
      row.check_in_at,
      row.check_out_at,
      leaves
    );

    daily.push({
      workDate: row.work_date,
      employeeId: row.employee_id,
      employeeName: row.full_name,
      checkInTime: formatTimeInTashkent(row.check_in_at),
      checkOutTime: formatTimeInTashkent(row.check_out_at),
      lateMinutes: row.late_minutes || 0,
      inOfficeMinutes,
      outOfOfficeMinutes,
      inOfficeText: formatMinutesHuman(inOfficeMinutes, locale),
      outOfOfficeText: formatMinutesHuman(outOfOfficeMinutes, locale),
    });

    if (!summaryMap.has(row.employee_id)) {
      summaryMap.set(row.employee_id, {
        employeeId: row.employee_id,
        employeeName: row.full_name,
        daysWorked: 0,
        lateCount: 0,
        inOfficeMinutes: 0,
        outOfOfficeMinutes: 0,
      });
    }

    const s = summaryMap.get(row.employee_id)!;
    if (row.check_in_at) {
      s.daysWorked += 1;
    }
    if (row.is_late || row.late_minutes > 0) {
      s.lateCount += 1;
    }
    s.inOfficeMinutes += inOfficeMinutes;
    s.outOfOfficeMinutes += outOfOfficeMinutes;
  }

  const summary: SummaryReportRow[] = Array.from(summaryMap.values()).map((s) => ({
    ...s,
    inOfficeText: formatMinutesHuman(s.inOfficeMinutes, locale),
    outOfOfficeText: formatMinutesHuman(s.outOfOfficeMinutes, locale),
  }));

  return { fromDate, toDate, summary, daily };
}
