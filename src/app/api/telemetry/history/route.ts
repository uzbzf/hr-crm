import { NextResponse } from 'next/server';
import { getDb, type PositionSource } from '@/lib/db';
import { requireUser } from '@/lib/auth';

interface HistoryRow {
  id: number;
  employee_id: number;
  office_x_pct: number | null;
  office_y_pct: number | null;
  zone_name: string | null;
  lat: number | null;
  lng: number | null;
  source: PositionSource;
  recorded_at: string;
}

export async function GET(request: Request) {
  try {
    await requireUser();
    const { searchParams } = new URL(request.url);
    const employeeId = Number(searchParams.get('employeeId'));
    const limitParam = Number(searchParams.get('limit')) || 120;
    const limit = Math.min(300, Math.max(10, limitParam));

    if (!Number.isInteger(employeeId) || employeeId <= 0) {
      return NextResponse.json({ error: 'INVALID_EMPLOYEE_ID' }, { status: 400 });
    }

    const db = getDb();
    const rows = db
      .prepare(
        `SELECT id, employee_id, office_x_pct, office_y_pct, zone_name, lat, lng, source, recorded_at
         FROM location_logs
         WHERE employee_id = ?
         ORDER BY id DESC
         LIMIT ?`
      )
      .all(employeeId, limit) as unknown as HistoryRow[];

    // Return chronologically (oldest -> newest) so polylines draw cleanly
    const points = rows.reverse().map((r) => ({
      id: r.id,
      officeX: r.office_x_pct,
      officeY: r.office_y_pct,
      zoneName: r.zone_name,
      lat: r.lat,
      lng: r.lng,
      source: r.source,
      recordedAt: r.recorded_at,
    }));

    return NextResponse.json({ employeeId, points });
  } catch (err) {
    if (err instanceof Error && err.message === 'UNAUTHORIZED') {
      return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
    }
    console.error('GET /api/telemetry/history error:', err);
    return NextResponse.json({ error: 'SERVER_ERROR' }, { status: 500 });
  }
}
