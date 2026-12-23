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

function clampPct(v: unknown, fallback: number): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(98, Math.max(2, Number(n.toFixed(2))));
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireAdmin();
    const { id } = await context.params;
    const deskId = Number(id);
    if (!Number.isInteger(deskId) || deskId <= 0) {
      return NextResponse.json({ error: 'INVALID_ID' }, { status: 400 });
    }

    const db = getDb();
    const current = db
      .prepare('SELECT * FROM office_desks WHERE id = ?')
      .get(deskId) as
      | {
          id: number;
          desk_code: string;
          computer_code: string;
          employee_id: number | null;
          x_pct: number;
          y_pct: number;
        }
      | undefined;

    if (!current) {
      return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
    }

    const body = await request.json();
    const deskCode = String(body.deskCode ?? current.desk_code).trim();
    const computerCode = String(body.computerCode ?? current.computer_code).trim();
    const hasEmployee = Object.prototype.hasOwnProperty.call(body, 'employeeId');
    const employeeId = hasEmployee
      ? body.employeeId === null || body.employeeId === ''
        ? null
        : Number(body.employeeId)
      : current.employee_id;
    const xPct = body.xPct !== undefined ? clampPct(body.xPct, current.x_pct) : current.x_pct;
    const yPct = body.yPct !== undefined ? clampPct(body.yPct, current.y_pct) : current.y_pct;

    if (!deskCode || !computerCode) {
      return NextResponse.json({ error: 'MISSING_FIELDS' }, { status: 400 });
    }

    db.prepare(
      `UPDATE office_desks
       SET desk_code = ?, computer_code = ?, employee_id = ?, x_pct = ?, y_pct = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(deskCode, computerCode, employeeId, xPct, yPct, deskId);

    if (employeeId) {
      db.prepare("UPDATE employees SET desk_code = ?, updated_at = datetime('now') WHERE id = ?").run(
        deskCode,
        employeeId
      );
    }

    const updated = db
      .prepare(
        `SELECT
          d.id, d.desk_code, d.computer_code, d.employee_id,
          e.full_name AS employee_name, e.position AS employee_position, e.status AS employee_status,
          d.x_pct, d.y_pct, d.created_at, d.updated_at
         FROM office_desks d
         LEFT JOIN employees e ON e.id = d.employee_id
         WHERE d.id = ?`
      )
      .get(deskId) as unknown as DeskRow;

    return NextResponse.json({ desk: mapDesk(updated) });
  } catch (err) {
    if (err instanceof Error && err.message === 'UNAUTHORIZED') {
      return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
    }
    if (err instanceof Error && err.message === 'FORBIDDEN') {
      return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
    }
    console.error('PATCH /api/office-plan/desks/[id] error:', err);
    return NextResponse.json({ error: 'SERVER_ERROR' }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireAdmin();
    const { id } = await context.params;
    const deskId = Number(id);
    if (!Number.isInteger(deskId) || deskId <= 0) {
      return NextResponse.json({ error: 'INVALID_ID' }, { status: 400 });
    }

    const db = getDb();
    db.prepare('DELETE FROM office_desks WHERE id = ?').run(deskId);
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof Error && err.message === 'UNAUTHORIZED') {
      return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
    }
    if (err instanceof Error && err.message === 'FORBIDDEN') {
      return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
    }
    console.error('DELETE /api/office-plan/desks/[id] error:', err);
    return NextResponse.json({ error: 'SERVER_ERROR' }, { status: 500 });
  }
}
