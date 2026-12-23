import { NextResponse } from 'next/server';
import fs from 'node:fs';
import path from 'node:path';
import { getDb, getUploadsDir } from '@/lib/db';
import { requireUser } from '@/lib/auth';

export async function GET() {
  try {
    await requireUser();
    const db = getDb();
    const row = db
      .prepare('SELECT image_filename, image_mime FROM office_plan WHERE id = 1')
      .get() as { image_filename: string | null; image_mime: string | null } | undefined;

    if (!row?.image_filename) {
      return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
    }

    const filePath = path.join(getUploadsDir(), path.basename(row.image_filename));
    if (!fs.existsSync(filePath)) {
      return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
    }

    const buffer = fs.readFileSync(filePath);
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        'Content-Type': row.image_mime || 'application/octet-stream',
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    if (err instanceof Error && err.message === 'UNAUTHORIZED') {
      return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
    }
    console.error('GET /api/office-plan/image error:', err);
    return NextResponse.json({ error: 'SERVER_ERROR' }, { status: 500 });
  }
}
