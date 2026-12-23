import { NextResponse } from 'next/server';
import { getDb, type OfficeZoneItem, type OfficeZoneType } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';

const VALID_ZONE_TYPES: OfficeZoneType[] = [
  'reception',
  'kitchen',
  'meeting',
  'restroom',
  'dev_zone',
  'design_zone',
  'lounge',
  'server_room',
  'custom',
];

function clamp(v: unknown, min: number, max: number, fallback: number): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Number(n.toFixed(2))));
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireAdmin();
    const { id } = await context.params;
    const zoneId = Number(id);
    if (!Number.isInteger(zoneId) || zoneId <= 0) {
      return NextResponse.json({ error: 'INVALID_ID' }, { status: 400 });
    }

    const db = getDb();
    const current = db
      .prepare('SELECT * FROM office_zones WHERE id = ?')
      .get(zoneId) as
      | {
          id: number;
          name: string;
          zone_type: OfficeZoneType;
          color: string;
          x_pct: number;
          y_pct: number;
          width_pct: number;
          height_pct: number;
        }
      | undefined;

    if (!current) {
      return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
    }

    const body = await request.json();
    const name = String(body.name ?? current.name).trim();
    const zoneType: OfficeZoneType = VALID_ZONE_TYPES.includes(body.zoneType)
      ? body.zoneType
      : current.zone_type;
    const color = /^#[0-9a-fA-F]{6}$/.test(String(body.color || ''))
      ? String(body.color)
      : current.color;
    const xPct = body.xPct !== undefined ? clamp(body.xPct, 0, 96, current.x_pct) : current.x_pct;
    const yPct = body.yPct !== undefined ? clamp(body.yPct, 0, 96, current.y_pct) : current.y_pct;
    const widthPct =
      body.widthPct !== undefined
        ? clamp(body.widthPct, 4, 100 - xPct, current.width_pct)
        : current.width_pct;
    const heightPct =
      body.heightPct !== undefined
        ? clamp(body.heightPct, 4, 100 - yPct, current.height_pct)
        : current.height_pct;

    if (!name) {
      return NextResponse.json({ error: 'MISSING_FIELDS' }, { status: 400 });
    }

    db.prepare(
      `UPDATE office_zones
       SET name = ?, zone_type = ?, color = ?, x_pct = ?, y_pct = ?, width_pct = ?, height_pct = ?
       WHERE id = ?`
    ).run(name, zoneType, color, xPct, yPct, widthPct, heightPct, zoneId);

    const row = db
      .prepare('SELECT * FROM office_zones WHERE id = ?')
      .get(zoneId) as {
      id: number;
      name: string;
      zone_type: OfficeZoneType;
      color: string;
      x_pct: number;
      y_pct: number;
      width_pct: number;
      height_pct: number;
      created_at: string;
    };

    const zone: OfficeZoneItem = {
      id: row.id,
      name: row.name,
      zoneType: row.zone_type,
      color: row.color,
      xPct: row.x_pct,
      yPct: row.y_pct,
      widthPct: row.width_pct,
      heightPct: row.height_pct,
      createdAt: row.created_at,
    };

    return NextResponse.json({ zone });
  } catch (err) {
    if (err instanceof Error && err.message === 'UNAUTHORIZED') {
      return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
    }
    if (err instanceof Error && err.message === 'FORBIDDEN') {
      return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
    }
    console.error('PATCH /api/office-plan/zones/[id] error:', err);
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
    const zoneId = Number(id);
    if (!Number.isInteger(zoneId) || zoneId <= 0) {
      return NextResponse.json({ error: 'INVALID_ID' }, { status: 400 });
    }

    const db = getDb();
    db.prepare('DELETE FROM office_zones WHERE id = ?').run(zoneId);
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof Error && err.message === 'UNAUTHORIZED') {
      return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
    }
    if (err instanceof Error && err.message === 'FORBIDDEN') {
      return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
    }
    console.error('DELETE /api/office-plan/zones/[id] error:', err);
    return NextResponse.json({ error: 'SERVER_ERROR' }, { status: 500 });
  }
}
