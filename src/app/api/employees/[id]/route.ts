import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { getDb, toSafeEmployee, type EmployeeRow, type UserRole } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireAdmin();
    const { id } = await context.params;
    const employeeId = Number(id);
    if (!Number.isInteger(employeeId) || employeeId <= 0) {
      return NextResponse.json({ error: 'INVALID_ID' }, { status: 400 });
    }

    const db = getDb();
    const current = db
      .prepare('SELECT * FROM employees WHERE id = ?')
      .get(employeeId) as unknown as EmployeeRow | undefined;

    if (!current) {
      return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
    }

    const body = await request.json();
    const fullName = String(body.fullName ?? current.full_name).trim();
    const position = String(body.position ?? current.position).trim();
    const login = String(body.login ?? current.login).trim().toLowerCase();
    const deskCode = String(body.deskCode ?? current.desk_code).trim();
    const role: UserRole =
      body.role === 'admin' || body.role === 'employee' ? body.role : current.role;
    const newPassword = typeof body.password === 'string' ? body.password.trim() : '';

    if (!fullName || !position || !login || !deskCode) {
      return NextResponse.json({ error: 'MISSING_FIELDS' }, { status: 400 });
    }

    const conflict = db
      .prepare('SELECT id FROM employees WHERE LOWER(login) = ? AND id != ?')
      .get(login, employeeId);
    if (conflict) {
      return NextResponse.json({ error: 'LOGIN_EXISTS' }, { status: 409 });
    }

    const passwordHash = newPassword
      ? await bcrypt.hash(newPassword, 10)
      : current.password_hash;

    db.prepare(
      `UPDATE employees
       SET full_name = ?, position = ?, login = ?, password_hash = ?, role = ?, desk_code = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(fullName, position, login, passwordHash, role, deskCode, employeeId);

    const updated = db
      .prepare('SELECT * FROM employees WHERE id = ?')
      .get(employeeId) as unknown as EmployeeRow;

    return NextResponse.json({ employee: toSafeEmployee(updated) });
  } catch (err) {
    if (err instanceof Error && err.message === 'UNAUTHORIZED') {
      return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
    }
    if (err instanceof Error && err.message === 'FORBIDDEN') {
      return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
    }
    console.error('PATCH /api/employees/[id] error:', err);
    return NextResponse.json({ error: 'SERVER_ERROR' }, { status: 500 });
  }
}
