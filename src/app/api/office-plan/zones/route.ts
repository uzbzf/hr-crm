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

export async function POST(request: Request) {
  try {
    await requireAdmin();
    const body = await request.json();

    const name = String(body.name || '').trim();
    const zoneType: OfficeZoneType = VALID_ZONE_TYPES.includes(body.zoneType)
      ? body.zoneType
      : 'custom';
    const color = /^#[0-9a-fA-F]{6}$/.test(String(body.color || ''))
      ? String(body.color)
      : '#6366f1';

    const xPct = clamp(body.xPct, 0, 96, 10);
    const yPct = clamp(body.yPct, 0, 96, 10);
    const widthPct = clamp(body.widthPct, 4, 100 - xPct, 18);
    const heightPct = clamp(body.heightPct, 4, 100 - yPct, 18);

    if (!name) {
      return NextResponse.json({ error: 'MISSING_FIELDS' }, { status: 400 });
    }

    const db = getDb();
    const result = db
      .prepare(
        `INSERT INTO office_zones (name, zone_type, color, x_pct, y_pct, width_pct, height_pct)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(name, zoneType, color, xPct, yPct, widthPct, heightPct);

    const row = db
      .prepare('SELECT * FROM office_zones WHERE id = ?')
      .get(Number(result.lastInsertRowid)) as {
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

    return NextResponse.json({ zone }, { status: 201 });
  } catch (err) {
    if (err instanceof Error && err.message === 'UNAUTHORIZED') {
      return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
    }
    if (err instanceof Error && err.message === 'FORBIDDEN') {
      return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
    }
    console.error('POST /api/office-plan/zones error:', err);
    return NextResponse.json({ error: 'SERVER_ERROR' }, { status: 500 });
  }
}
