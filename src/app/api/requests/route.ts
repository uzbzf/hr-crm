import { NextResponse } from 'next/server';
import { getDb, type RequestItem, type RequestStatus } from '@/lib/db';
import { requireUser } from '@/lib/auth';

const VALID_STATUSES: RequestStatus[] = ['new', 'assigned', 'in_progress', 'done'];

interface JoinedRequestRow {
  id: number;
  client_id: number;
  client_name: string;
  client_phone: string;
  client_address: string;
  client_lat: number;
  client_lng: number;
  description: string;
  status: RequestStatus;
  assignee_id: number | null;
  assignee_name: string | null;
  assignee_position: string | null;
  due_date: string;
  created_at: string;
  updated_at: string;
}

function mapRequest(row: JoinedRequestRow): RequestItem {
  return {
    id: row.id,
    clientId: row.client_id,
    clientName: row.client_name,
    clientPhone: row.client_phone,
    clientAddress: row.client_address,
    clientLat: row.client_lat,
    clientLng: row.client_lng,
    description: row.description,
    status: row.status,
    assigneeId: row.assignee_id,
    assigneeName: row.assignee_name,
    assigneePosition: row.assignee_position,
    dueDate: row.due_date,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const BASE_SELECT = `
  SELECT
    r.id,
    r.client_id,
    c.name AS client_name,
    c.phone AS client_phone,
    c.address AS client_address,
    c.lat AS client_lat,
    c.lng AS client_lng,
    r.description,
    r.status,
    r.assignee_id,
    e.full_name AS assignee_name,
    e.position AS assignee_position,
    r.due_date,
    r.created_at,
    r.updated_at
  FROM requests r
  JOIN clients c ON c.id = r.client_id
  LEFT JOIN employees e ON e.id = r.assignee_id
`;

export async function GET(request: Request) {
  try {
    await requireUser();
    const { searchParams } = new URL(request.url);
    const statusParam = searchParams.get('status') as RequestStatus | null;

    const db = getDb();
    let rows: JoinedRequestRow[];
    if (statusParam && VALID_STATUSES.includes(statusParam)) {
      rows = db
        .prepare(`${BASE_SELECT} WHERE r.status = ? ORDER BY r.id DESC`)
        .all(statusParam) as unknown as JoinedRequestRow[];
    } else {
      rows = db
        .prepare(`${BASE_SELECT} ORDER BY r.id DESC`)
        .all() as unknown as JoinedRequestRow[];
    }

    return NextResponse.json({ requests: rows.map(mapRequest) });
  } catch (err) {
    if (err instanceof Error && err.message === 'UNAUTHORIZED') {
      return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
    }
    console.error('GET /api/requests error:', err);
    return NextResponse.json({ error: 'SERVER_ERROR' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    await requireUser();
    const body = await request.json();

    const clientId = Number(body.clientId);
    const description = String(body.description || '').trim();
    const dueDate = String(body.dueDate || '').trim();
    const assigneeId =
      body.assigneeId !== null && body.assigneeId !== undefined && body.assigneeId !== ''
        ? Number(body.assigneeId)
        : null;

    let status: RequestStatus = VALID_STATUSES.includes(body.status)
      ? body.status
      : assigneeId
        ? 'assigned'
        : 'new';

    if (status === 'new' && assigneeId && !body.status) {
      status = 'assigned';
    }

    if (!Number.isInteger(clientId) || clientId <= 0 || !description || !dueDate) {
      return NextResponse.json({ error: 'MISSING_FIELDS' }, { status: 400 });
    }

    const db = getDb();
    const result = db
      .prepare(
        `INSERT INTO requests (client_id, description, status, assignee_id, due_date)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(clientId, description, status, assigneeId, dueDate);

    const created = db
      .prepare(`${BASE_SELECT} WHERE r.id = ?`)
      .get(Number(result.lastInsertRowid)) as unknown as JoinedRequestRow;

    return NextResponse.json({ request: mapRequest(created) }, { status: 201 });
  } catch (err) {
    if (err instanceof Error && err.message === 'UNAUTHORIZED') {
      return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
    }
    console.error('POST /api/requests error:', err);
    return NextResponse.json({ error: 'SERVER_ERROR' }, { status: 500 });
  }
}
