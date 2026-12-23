import { NextResponse } from 'next/server';
import fs from 'node:fs';
import path from 'node:path';
import { getDb, getUploadsDir } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';

const ALLOWED_TYPES: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
};

const MAX_BYTES = 10 * 1024 * 1024; // 10 MB

export async function POST(request: Request) {
  try {
    await requireAdmin();
    const formData = await request.formData();
    const file = formData.get('file');

    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'NO_FILE' }, { status: 400 });
    }

    const ext = ALLOWED_TYPES[file.type];
    if (!ext) {
      return NextResponse.json({ error: 'UNSUPPORTED_TYPE' }, { status: 400 });
    }

    if (file.size > MAX_BYTES) {
      return NextResponse.json({ error: 'FILE_TOO_LARGE' }, { status: 400 });
    }

    const width = Number(formData.get('width')) || 1200;
    const height = Number(formData.get('height')) || 720;

    const uploadsDir = getUploadsDir();
    const db = getDb();

    // Remove previous uploaded file if it exists
    const prev = db
      .prepare('SELECT image_filename FROM office_plan WHERE id = 1')
      .get() as { image_filename: string | null } | undefined;

    if (prev?.image_filename) {
      const oldPath = path.join(uploadsDir, path.basename(prev.image_filename));
      if (fs.existsSync(oldPath)) {
        fs.unlinkSync(oldPath);
      }
    }

    const filename = `floor-plan-${Date.now()}.${ext}`;
    const targetPath = path.join(uploadsDir, filename);
    const buffer = Buffer.from(await file.arrayBuffer());
    fs.writeFileSync(targetPath, buffer);

    db.prepare(
      `UPDATE office_plan
       SET image_filename = ?, image_mime = ?, width = ?, height = ?, updated_at = datetime('now')
       WHERE id = 1`
    ).run(filename, file.type, Math.max(100, Math.round(width)), Math.max(100, Math.round(height)));

    const updated = db
      .prepare('SELECT * FROM office_plan WHERE id = 1')
      .get() as { updated_at: string; width: number; height: number };

    return NextResponse.json({
      plan: {
        hasImage: true,
        imageUrl: `/api/office-plan/image?v=${encodeURIComponent(updated.updated_at)}`,
        width: updated.width,
        height: updated.height,
        updatedAt: updated.updated_at,
      },
    });
  } catch (err) {
    if (err instanceof Error && err.message === 'UNAUTHORIZED') {
      return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
    }
    if (err instanceof Error && err.message === 'FORBIDDEN') {
      return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
    }
    console.error('POST /api/office-plan/upload error:', err);
    return NextResponse.json({ error: 'SERVER_ERROR' }, { status: 500 });
  }
}

export async function DELETE() {
  try {
    await requireAdmin();
    const db = getDb();
    const uploadsDir = getUploadsDir();

    const prev = db
      .prepare('SELECT image_filename FROM office_plan WHERE id = 1')
      .get() as { image_filename: string | null } | undefined;

    if (prev?.image_filename) {
      const oldPath = path.join(uploadsDir, path.basename(prev.image_filename));
      if (fs.existsSync(oldPath)) {
        fs.unlinkSync(oldPath);
      }
    }

    db.prepare(
      `UPDATE office_plan
       SET image_filename = NULL, image_mime = NULL, width = 1200, height = 720, updated_at = datetime('now')
       WHERE id = 1`
    ).run();

    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof Error && err.message === 'UNAUTHORIZED') {
      return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
    }
    if (err instanceof Error && err.message === 'FORBIDDEN') {
      return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
    }
    console.error('DELETE /api/office-plan/upload error:', err);
    return NextResponse.json({ error: 'SERVER_ERROR' }, { status: 500 });
  }
}
