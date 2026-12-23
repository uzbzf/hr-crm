import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth';
import { buildReportData } from '@/lib/reports';
import { getTashkentParts } from '@/lib/attendance';
import type { Locale } from '@/lib/i18n';

export async function GET(request: Request) {
  try {
    await requireAdmin();
    const { searchParams } = new URL(request.url);
    const { workDate } = getTashkentParts();

    const fromDate = searchParams.get('from') || workDate;
    const toDate = searchParams.get('to') || workDate;
    const locale: Locale = searchParams.get('lang') === 'uz' ? 'uz' : 'ru';

    const data = buildReportData(fromDate, toDate, locale);
    return NextResponse.json(data);
  } catch (err) {
    if (err instanceof Error && err.message === 'UNAUTHORIZED') {
      return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
    }
    if (err instanceof Error && err.message === 'FORBIDDEN') {
      return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
    }
    console.error('GET /api/reports/data error:', err);
    return NextResponse.json({ error: 'SERVER_ERROR' }, { status: 500 });
  }
}
