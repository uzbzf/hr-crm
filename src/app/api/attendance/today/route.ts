import { NextResponse } from 'next/server';
import {
  getDb,
  type AttendanceRecord,
  type EmployeeAttendanceSummary,
  type EmployeeStatus,
} from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { getTashkentParts, isPastGraceTime } from '@/lib/attendance';

interface AttendanceRow {
  id: number;
  employee_id: number;
  work_date: string;
  check_in_at: string | null;
  check_out_at: string | null;
  is_late: number;
  late_minutes: number;
}

interface SummaryRow {
  id: number;
  full_name: string;
  position: string;
  desk_code: string;
  computer_code: string | null;
  status: EmployeeStatus;
  check_in_at: string | null;
  check_out_at: string | null;
  is_late: number | null;
  late_minutes: number | null;
}

export async function GET() {
  try {
    const user = await requireUser();
    const db = getDb();
    const now = new Date();
    const { workDate, timeText } = getTashkentParts(now);
    const pastGrace = isPastGraceTime(now);

    const myRow = db
      .prepare('SELECT * FROM attendance_days WHERE employee_id = ? AND work_date = ?')
      .get(user.id, workDate) as unknown as AttendanceRow | undefined;

    const myDesk = db
      .prepare(
        'SELECT desk_code, computer_code FROM office_desks WHERE employee_id = ? ORDER BY id ASC LIMIT 1'
      )
      .get(user.id) as { desk_code: string; computer_code: string } | undefined;

    const today: AttendanceRecord | null = myRow
      ? {
          id: myRow.id,
          employeeId: myRow.employee_id,
          workDate: myRow.work_date,
          checkInAt: myRow.check_in_at,
          checkOutAt: myRow.check_out_at,
          isLate: Boolean(myRow.is_late),
          lateMinutes: myRow.late_minutes,
        }
      : null;

    let employeesAttendance: EmployeeAttendanceSummary[] = [];
    let missingCheckIn: EmployeeAttendanceSummary[] = [];

    if (user.role === 'admin') {
      const rows = db
        .prepare(
          `SELECT
            e.id,
            e.full_name,
            e.position,
            COALESCE(d.desk_code, e.desk_code) AS desk_code,
            d.computer_code,
            e.status,
            a.check_in_at,
            a.check_out_at,
            a.is_late,
            a.late_minutes
           FROM employees e
           LEFT JOIN office_desks d ON d.employee_id = e.id
           LEFT JOIN attendance_days a ON a.employee_id = e.id AND a.work_date = ?
           WHERE e.role = 'employee'
           GROUP BY e.id
           ORDER BY e.id ASC`
        )
        .all(workDate) as unknown as SummaryRow[];

      employeesAttendance = rows.map((r) => ({
        id: r.id,
        fullName: r.full_name,
        position: r.position,
        deskCode: r.desk_code,
        computerCode: r.computer_code,
        status: r.status,
        checkInAt: r.check_in_at,
        checkOutAt: r.check_out_at,
        isLate: Boolean(r.is_late),
        lateMinutes: r.late_minutes || 0,
      }));

      missingCheckIn = employeesAttendance.filter((e) => !e.checkInAt);
    }

    return NextResponse.json({
      workDate,
      serverTime: timeText,
      isPastGrace: pastGrace,
      today,
      assignedDesk: {
        deskCode: myDesk?.desk_code || user.deskCode,
        computerCode: myDesk?.computer_code || null,
      },
      employeesAttendance,
      missingCheckIn,
    });
  } catch (err) {
    if (err instanceof Error && err.message === 'UNAUTHORIZED') {
      return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
    }
    console.error('GET /api/attendance/today error:', err);
    return NextResponse.json({ error: 'SERVER_ERROR' }, { status: 500 });
  }
}
