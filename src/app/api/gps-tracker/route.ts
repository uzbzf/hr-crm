import { NextResponse } from 'next/server';
import { getDb, toSafeEmployee, type EmployeeRow, type PositionSource } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { getTashkentParts } from '@/lib/attendance';

interface HistoryRow {
  id: number;
  lat: number | null;
  lng: number | null;
  source: PositionSource;
  recorded_at: string;
}

export async function GET() {
  try {
    await requireUser();
    const db = getDb();
    const { workDate } = getTashkentParts();

    const empRow = db
      .prepare('SELECT * FROM employees WHERE login = ?')
      .get('gps_tracker') as unknown as EmployeeRow | undefined;

    if (!empRow) {
      return NextResponse.json({ error: 'GPS_EMPLOYEE_NOT_FOUND' }, { status: 404 });
    }

    const attendance = db
      .prepare('SELECT * FROM attendance_days WHERE employee_id = ? AND work_date = ?')
      .get(empRow.id, workDate) as
      | {
          check_in_at: string | null;
          check_out_at: string | null;
          is_late: number;
          late_minutes: number;
        }
      | undefined;

    const latestPos = db
      .prepare('SELECT lat, lng, source, updated_at FROM employee_positions WHERE employee_id = ?')
      .get(empRow.id) as
      | { lat: number | null; lng: number | null; source: PositionSource; updated_at: string }
      | undefined;

    // Fetch GPS points recorded strictly since check-in today
    let points: Array<{ id: number; lat: number; lng: number; source: string; recordedAt: string }> = [];
    if (attendance?.check_in_at) {
      const rows = db
        .prepare(
          `SELECT id, lat, lng, source, recorded_at
           FROM location_logs
           WHERE employee_id = ?
             AND lat IS NOT NULL
             AND lng IS NOT NULL
             AND recorded_at >= ?
           ORDER BY id ASC
           LIMIT 500`
        )
        .all(empRow.id, attendance.check_in_at) as unknown as HistoryRow[];

      points = rows
        .filter((r) => r.lat !== null && r.lng !== null)
        .map((r) => ({
          id: r.id,
          lat: r.lat as number,
          lng: r.lng as number,
          source: r.source,
          recordedAt: r.recorded_at,
        }));
    }

    return NextResponse.json({
      employee: toSafeEmployee(empRow),
      today: attendance
        ? {
            checkInAt: attendance.check_in_at,
            checkOutAt: attendance.check_out_at,
            isLate: Boolean(attendance.is_late),
            lateMinutes: attendance.late_minutes || 0,
          }
        : null,
      latestPosition:
        latestPos && latestPos.lat !== null && latestPos.lng !== null
          ? {
              lat: latestPos.lat,
              lng: latestPos.lng,
              source: latestPos.source,
              updatedAt: latestPos.updated_at,
            }
          : null,
      points,
    });
  } catch (err) {
    if (err instanceof Error && err.message === 'UNAUTHORIZED') {
      return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
    }
    console.error('GET /api/gps-tracker error:', err);
    return NextResponse.json({ error: 'SERVER_ERROR' }, { status: 500 });
  }
}
