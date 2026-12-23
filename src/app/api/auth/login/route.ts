import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { getDb, toSafeEmployee, type EmployeeRow } from '@/lib/db';
import { createSessionToken, SESSION_COOKIE_NAME } from '@/lib/auth';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const login = String(body.login || '').trim().toLowerCase();
    const password = String(body.password || '');

    if (!login || !password) {
      return NextResponse.json({ error: 'INVALID_CREDENTIALS' }, { status: 400 });
    }

    const db = getDb();
    const row = db
      .prepare('SELECT * FROM employees WHERE LOWER(login) = ?')
      .get(login) as unknown as EmployeeRow | undefined;

    if (!row) {
      return NextResponse.json({ error: 'INVALID_CREDENTIALS' }, { status: 401 });
    }

    const isValid = await bcrypt.compare(password, row.password_hash);
    if (!isValid) {
      return NextResponse.json({ error: 'INVALID_CREDENTIALS' }, { status: 401 });
    }

    const user = toSafeEmployee(row);
    const token = await createSessionToken({
      userId: user.id,
      login: user.login,
      role: user.role,
      fullName: user.fullName,
    });

    const response = NextResponse.json({ user });
    response.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 60 * 60 * 24 * 7,
    });

    return response;
  } catch (err) {
    console.error('Login error:', err);
    return NextResponse.json({ error: 'SERVER_ERROR' }, { status: 500 });
  }
}
