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

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireUser();
    const { id } = await context.params;
    const requestId = Number(id);
    if (!Number.isInteger(requestId) || requestId <= 0) {
      return NextResponse.json({ error: 'INVALID_ID' }, { status: 400 });
    }

    const db = getDb();
    const existing = db
      .prepare('SELECT * FROM requests WHERE id = ?')
      .get(requestId) as
      | {
          id: number;
          description: string;
          status: RequestStatus;
          assignee_id: number | null;
          due_date: string;
        }
      | undefined;

    if (!existing) {
      return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
    }

    const body = await request.json();
    const hasAssigneeField = Object.prototype.hasOwnProperty.call(body, 'assigneeId');
    const nextAssigneeId = hasAssigneeField
      ? body.assigneeId === null || body.assigneeId === ''
        ? null
        : Number(body.assigneeId)
      : existing.assignee_id;

    let nextStatus: RequestStatus = VALID_STATUSES.includes(body.status)
      ? body.status
      : existing.status;

    if (!body.status && hasAssigneeField && nextAssigneeId && existing.status === 'new') {
      nextStatus = 'assigned';
    }

    const nextDescription =
      typeof body.description === 'string' && body.description.trim()
        ? body.description.trim()
        : existing.description;
    const nextDueDate =
      typeof body.dueDate === 'string' && body.dueDate.trim()
        ? body.dueDate.trim()
        : existing.due_date;

    db.prepare(
      `UPDATE requests
       SET description = ?, status = ?, assignee_id = ?, due_date = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(nextDescription, nextStatus, nextAssigneeId, nextDueDate, requestId);

    const updated = db
      .prepare(`${BASE_SELECT} WHERE r.id = ?`)
      .get(requestId) as unknown as JoinedRequestRow;

    return NextResponse.json({ request: mapRequest(updated) });
  } catch (err) {
    if (err instanceof Error && err.message === 'UNAUTHORIZED') {
      return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
    }
    console.error('PATCH /api/requests/[id] error:', err);
    return NextResponse.json({ error: 'SERVER_ERROR' }, { status: 500 });
  }
}
