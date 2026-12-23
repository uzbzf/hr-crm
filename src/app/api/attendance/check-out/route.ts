import { NextResponse } from 'next/server';
import { getDb, type AttendanceRecord } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { getTashkentParts } from '@/lib/attendance';

interface AttendanceRow {
  id: number;
  employee_id: number;
  work_date: string;
  check_in_at: string | null;
  check_out_at: string | null;
  is_late: number;
  late_minutes: number;
}

export async function POST() {
  try {
    const user = await requireUser();
    const db = getDb();
    const now = new Date();
    const { workDate } = getTashkentParts(now);
    const checkOutIso = now.toISOString();

    const existing = db
      .prepare('SELECT * FROM attendance_days WHERE employee_id = ? AND work_date = ?')
      .get(user.id, workDate) as unknown as AttendanceRow | undefined;

    if (!existing) {
      return NextResponse.json({ error: 'NOT_CHECKED_IN' }, { status: 400 });
    }

    db.prepare('UPDATE attendance_days SET check_out_at = ? WHERE id = ?').run(
      checkOutIso,
      existing.id
    );

    db.prepare("UPDATE employees SET status = 'off_work', updated_at = datetime('now') WHERE id = ?").run(
      user.id
    );

    const row = db
      .prepare('SELECT * FROM attendance_days WHERE id = ?')
      .get(existing.id) as unknown as AttendanceRow;

    const record: AttendanceRecord = {
      id: row.id,
      employeeId: row.employee_id,
      workDate: row.work_date,
      checkInAt: row.check_in_at,
      checkOutAt: row.check_out_at,
      isLate: Boolean(row.is_late),
      lateMinutes: row.late_minutes,
    };

    return NextResponse.json({ today: record });
  } catch (err) {
    if (err instanceof Error && err.message === 'UNAUTHORIZED') {
      return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
    }
    console.error('POST /api/attendance/check-out error:', err);
    return NextResponse.json({ error: 'SERVER_ERROR' }, { status: 500 });
  }
}
