import { SignJWT, jwtVerify } from 'jose';
import { cookies } from 'next/headers';
import { getDb, toSafeEmployee, type EmployeeRow, type SafeEmployee, type UserRole } from './db';

export const SESSION_COOKIE_NAME = 'office_crm_session';

export interface SessionPayload {
  userId: number;
  login: string;
  role: UserRole;
  fullName: string;
}

function getSecretKey(): Uint8Array {
  const secret = process.env.AUTH_SECRET;
  if (!secret) {
    throw new Error('AUTH_SECRET is not configured in environment variables');
  }
  return new TextEncoder().encode(secret);
}

export async function createSessionToken(payload: SessionPayload): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('7d')
    .sign(getSecretKey());
}

export async function verifySessionToken(token: string): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getSecretKey());
    if (
      typeof payload.userId !== 'number' ||
      typeof payload.login !== 'string' ||
      (payload.role !== 'admin' && payload.role !== 'employee')
    ) {
      return null;
    }
    return {
      userId: payload.userId,
      login: payload.login,
      role: payload.role,
      fullName: String(payload.fullName || ''),
    };
  } catch {
    return null;
  }
}

export async function getCurrentUser(): Promise<SafeEmployee | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;

  const session = await verifySessionToken(token);
  if (!session) return null;

  const db = getDb();
  const row = db
    .prepare('SELECT * FROM employees WHERE id = ?')
    .get(session.userId) as unknown as EmployeeRow | undefined;

  if (!row) return null;
  return toSafeEmployee(row);
}

export async function requireUser(): Promise<SafeEmployee> {
  const user = await getCurrentUser();
  if (!user) {
    throw new Error('UNAUTHORIZED');
  }
  return user;
}

export async function requireAdmin(): Promise<SafeEmployee> {
  const user = await requireUser();
  if (user.role !== 'admin') {
    throw new Error('FORBIDDEN');
  }
  return user;
}
