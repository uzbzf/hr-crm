import { NextResponse } from 'next/server';
import { getDb, type ClientItem } from '@/lib/db';
import { requireUser } from '@/lib/auth';

interface ClientRow {
  id: number;
  name: string;
  phone: string;
  address: string;
  lat: number;
  lng: number;
  created_at: string;
}

function mapClient(row: ClientRow): ClientItem {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    address: row.address,
    lat: row.lat,
    lng: row.lng,
    createdAt: row.created_at,
  };
}

export async function GET() {
  try {
    await requireUser();
    const db = getDb();
    const rows = db
      .prepare('SELECT * FROM clients ORDER BY id DESC')
      .all() as unknown as ClientRow[];
    return NextResponse.json({ clients: rows.map(mapClient) });
  } catch (err) {
    if (err instanceof Error && err.message === 'UNAUTHORIZED') {
      return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
    }
    console.error('GET /api/clients error:', err);
    return NextResponse.json({ error: 'SERVER_ERROR' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    await requireUser();
    const body = await request.json();

    const name = String(body.name || '').trim();
    const phone = String(body.phone || '').trim();
    const address = String(body.address || '').trim();
    const lat = Number(body.lat);
    const lng = Number(body.lng);

    if (!name || !phone || !address || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      return NextResponse.json({ error: 'MISSING_FIELDS' }, { status: 400 });
    }

    const db = getDb();
    const result = db
      .prepare(
        `INSERT INTO clients (name, phone, address, lat, lng)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(name, phone, address, lat, lng);

    const created = db
      .prepare('SELECT * FROM clients WHERE id = ?')
      .get(Number(result.lastInsertRowid)) as unknown as ClientRow;

    return NextResponse.json({ client: mapClient(created) }, { status: 201 });
  } catch (err) {
    if (err instanceof Error && err.message === 'UNAUTHORIZED') {
      return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
    }
    console.error('POST /api/clients error:', err);
    return NextResponse.json({ error: 'SERVER_ERROR' }, { status: 500 });
  }
}
