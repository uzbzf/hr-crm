import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { getDb, toSafeEmployee, type EmployeeRow, type UserRole } from '@/lib/db';
import { requireAdmin, requireUser } from '@/lib/auth';

export async function GET() {
  try {
    await requireUser();
    const db = getDb();
    const rows = db
      .prepare('SELECT * FROM employees ORDER BY role ASC, id ASC')
      .all() as unknown as EmployeeRow[];
    return NextResponse.json({ employees: rows.map(toSafeEmployee) });
  } catch (err) {
    if (err instanceof Error && err.message === 'UNAUTHORIZED') {
      return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
    }
    console.error('GET /api/employees error:', err);
    return NextResponse.json({ error: 'SERVER_ERROR' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    await requireAdmin();
    const body = await request.json();

    const fullName = String(body.fullName || '').trim();
    const position = String(body.position || '').trim();
    const login = String(body.login || '').trim().toLowerCase();
    const password = String(body.password || '');
    const deskCode = String(body.deskCode || '').trim();
    const role: UserRole = body.role === 'admin' ? 'admin' : 'employee';

    if (!fullName || !position || !login || !password || !deskCode) {
      return NextResponse.json({ error: 'MISSING_FIELDS' }, { status: 400 });
    }

    const db = getDb();
    const existing = db
      .prepare('SELECT id FROM employees WHERE LOWER(login) = ?')
      .get(login);
    if (existing) {
      return NextResponse.json({ error: 'LOGIN_EXISTS' }, { status: 409 });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const result = db
      .prepare(
        `INSERT INTO employees (full_name, position, login, password_hash, role, desk_code, status)
         VALUES (?, ?, ?, ?, ?, ?, 'off_work')`
      )
      .run(fullName, position, login, passwordHash, role, deskCode);

    const created = db
      .prepare('SELECT * FROM employees WHERE id = ?')
      .get(Number(result.lastInsertRowid)) as unknown as EmployeeRow;

    return NextResponse.json({ employee: toSafeEmployee(created) }, { status: 201 });
  } catch (err) {
    if (err instanceof Error && err.message === 'UNAUTHORIZED') {
      return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
    }
    if (err instanceof Error && err.message === 'FORBIDDEN') {
      return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
    }
    console.error('POST /api/employees error:', err);
    return NextResponse.json({ error: 'SERVER_ERROR' }, { status: 500 });
  }
}
