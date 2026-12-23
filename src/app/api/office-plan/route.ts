import { NextResponse } from 'next/server';
import {
  getDb,
  type EmployeeStatus,
  type OfficeDeskItem,
  type OfficePlanConfig,
  type OfficeZoneItem,
  type OfficeZoneType,
} from '@/lib/db';
import { requireUser } from '@/lib/auth';

interface PlanRow {
  id: number;
  image_filename: string | null;
  image_mime: string | null;
  width: number;
  height: number;
  updated_at: string;
}

interface ZoneRow {
  id: number;
  name: string;
  zone_type: OfficeZoneType;
  color: string;
  x_pct: number;
  y_pct: number;
  width_pct: number;
  height_pct: number;
  created_at: string;
}

interface DeskRow {
  id: number;
  desk_code: string;
  computer_code: string;
  employee_id: number | null;
  employee_name: string | null;
  employee_position: string | null;
  employee_status: EmployeeStatus | null;
  x_pct: number;
  y_pct: number;
  created_at: string;
  updated_at: string;
}

export async function GET() {
  try {
    await requireUser();
    const db = getDb();

    const planRow = db
      .prepare('SELECT * FROM office_plan WHERE id = 1')
      .get() as unknown as PlanRow | undefined;

    const plan: OfficePlanConfig = {
      hasImage: Boolean(planRow?.image_filename),
      imageUrl: planRow?.image_filename
        ? `/api/office-plan/image?v=${encodeURIComponent(planRow.updated_at)}`
        : null,
      width: planRow?.width || 1200,
      height: planRow?.height || 720,
      updatedAt: planRow?.updated_at || new Date().toISOString(),
    };

    const zoneRows = db
      .prepare('SELECT * FROM office_zones ORDER BY id ASC')
      .all() as unknown as ZoneRow[];

    const zones: OfficeZoneItem[] = zoneRows.map((z) => ({
      id: z.id,
      name: z.name,
      zoneType: z.zone_type,
      color: z.color,
      xPct: z.x_pct,
      yPct: z.y_pct,
      widthPct: z.width_pct,
      heightPct: z.height_pct,
      createdAt: z.created_at,
    }));

    const deskRows = db
      .prepare(
        `SELECT
          d.id,
          d.desk_code,
          d.computer_code,
          d.employee_id,
          e.full_name AS employee_name,
          e.position AS employee_position,
          e.status AS employee_status,
          d.x_pct,
          d.y_pct,
          d.created_at,
          d.updated_at
         FROM office_desks d
         LEFT JOIN employees e ON e.id = d.employee_id
         ORDER BY d.id ASC`
      )
      .all() as unknown as DeskRow[];

    const desks: OfficeDeskItem[] = deskRows.map((d) => ({
      id: d.id,
      deskCode: d.desk_code,
      computerCode: d.computer_code,
      employeeId: d.employee_id,
      employeeName: d.employee_name,
      employeePosition: d.employee_position,
      employeeStatus: d.employee_status,
      xPct: d.x_pct,
      yPct: d.y_pct,
      createdAt: d.created_at,
      updatedAt: d.updated_at,
    }));

    return NextResponse.json({ plan, zones, desks });
  } catch (err) {
    if (err instanceof Error && err.message === 'UNAUTHORIZED') {
      return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
    }
    console.error('GET /api/office-plan error:', err);
    return NextResponse.json({ error: 'SERVER_ERROR' }, { status: 500 });
  }
}
