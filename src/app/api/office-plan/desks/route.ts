import { NextResponse } from 'next/server';
import { getDb, type EmployeeStatus, type OfficeDeskItem } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';

interface DeskRow {
  id: number;
  desk_code: string;
  computer_code: string;
  employee_id: number | null;
  employee_name: string | null;
  employee_position: string | null;
  employee_status: EmployeeStatus | null;
  x_pct: number;
  y_pct: number;
  created_at: string;
  updated_at: string;
}

function mapDesk(d: DeskRow): OfficeDeskItem {
  return {
    id: d.id,
    deskCode: d.desk_code,
    computerCode: d.computer_code,
    employeeId: d.employee_id,
    employeeName: d.employee_name,
    employeePosition: d.employee_position,
    employeeStatus: d.employee_status,
    xPct: d.x_pct,
    yPct: d.y_pct,
    createdAt: d.created_at,
    updatedAt: d.updated_at,
  };
}

function clampPct(v: unknown): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return 50;
  return Math.min(98, Math.max(2, Number(n.toFixed(2))));
}

export async function POST(request: Request) {
  try {
    await requireAdmin();
    const body = await request.json();

    const deskCode = String(body.deskCode || '').trim();
    const computerCode = String(body.computerCode || '').trim();
    const employeeId =
      body.employeeId !== null && body.employeeId !== undefined && body.employeeId !== ''
        ? Number(body.employeeId)
        : null;
    const xPct = clampPct(body.xPct);
    const yPct = clampPct(body.yPct);

    if (!deskCode || !computerCode) {
      return NextResponse.json({ error: 'MISSING_FIELDS' }, { status: 400 });
    }

    const db = getDb();
    const result = db
      .prepare(
        `INSERT INTO office_desks (desk_code, computer_code, employee_id, x_pct, y_pct)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(deskCode, computerCode, employeeId, xPct, yPct);

    if (employeeId) {
      db.prepare("UPDATE employees SET desk_code = ?, updated_at = datetime('now') WHERE id = ?").run(
        deskCode,
        employeeId
      );
    }

    const created = db
      .prepare(
        `SELECT
          d.id, d.desk_code, d.computer_code, d.employee_id,
          e.full_name AS employee_name, e.position AS employee_position, e.status AS employee_status,
          d.x_pct, d.y_pct, d.created_at, d.updated_at
         FROM office_desks d
         LEFT JOIN employees e ON e.id = d.employee_id
         WHERE d.id = ?`
      )
      .get(Number(result.lastInsertRowid)) as unknown as DeskRow;

    return NextResponse.json({ desk: mapDesk(created) }, { status: 201 });
  } catch (err) {
    if (err instanceof Error && err.message === 'UNAUTHORIZED') {
      return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
    }
    if (err instanceof Error && err.message === 'FORBIDDEN') {
      return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
    }
    console.error('POST /api/office-plan/desks error:', err);
    return NextResponse.json({ error: 'SERVER_ERROR' }, { status: 500 });
  }
}
