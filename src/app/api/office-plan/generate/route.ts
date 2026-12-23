import { NextResponse } from 'next/server';
import { generateRandomOfficeLayout, getDb } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';

export async function POST() {
  try {
    await requireAdmin();
    const db = getDb();
    generateRandomOfficeLayout(db, true);
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof Error && err.message === 'UNAUTHORIZED') {
      return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
    }
    if (err instanceof Error && err.message === 'FORBIDDEN') {
      return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
    }
    console.error('POST /api/office-plan/generate error:', err);
    return NextResponse.json({ error: 'SERVER_ERROR' }, { status: 500 });
  }
}
