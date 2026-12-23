import { getDb, type EmployeeStatus, type LivePositionItem, type PositionSource } from './db';

export const OFFICE_TASHKENT_COORDS = { lat: 41.3111, lng: 69.2797 };

export interface IncomingPositionInput {
  employeeId: number;
  source?: PositionSource;
  officeX?: number | null;
  officeY?: number | null;
  zoneName?: string | null;
  lat?: number | null;
  lng?: number | null;
}

interface SimTarget {
  officeX: number;
  officeY: number;
  zoneName: string | null;
  lat: number;
  lng: number;
  returningToDesk?: boolean;
}

const globalForSim = globalThis as unknown as {
  __officeCrmSimTimer?: ReturnType<typeof setInterval> | null;
  __officeCrmSimTargets?: Map<number, SimTarget>;
};

function getTargetsMap(): Map<number, SimTarget> {
  if (!globalForSim.__officeCrmSimTargets) {
    globalForSim.__officeCrmSimTargets = new Map();
  }
  return globalForSim.__officeCrmSimTargets;
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

function moveTowards(current: number, target: number, maxStep: number): number {
  const diff = target - current;
  if (Math.abs(diff) <= maxStep) return target;
  return current + Math.sign(diff) * maxStep;
}

/**
 * Unified server ingestion point for ALL position updates:
 * - Movement simulator (`simulator`)
 * - Phone browser GPS (`gps`)
 * - Physical indoor/outdoor sensors (`sensor`)
 *
 * Strictly enforces AGENTS.md rule: employees with status `off_work` are NOT tracked.
 */
export function recordPositionUpdate(input: IncomingPositionInput): {
  recorded: boolean;
  reason?: string;
} {
  const db = getDb();
  const employeeId = Number(input.employeeId);
  if (!Number.isInteger(employeeId) || employeeId <= 0) {
    return { recorded: false, reason: 'INVALID_EMPLOYEE' };
  }

  const emp = db
    .prepare('SELECT id, status FROM employees WHERE id = ?')
    .get(employeeId) as { id: number; status: EmployeeStatus } | undefined;

  if (!emp) {
    return { recorded: false, reason: 'EMPLOYEE_NOT_FOUND' };
  }

  // AGENTS.md rule: stop tracking & recording completely when off_work
  if (emp.status === 'off_work') {
    return { recorded: false, reason: 'EMPLOYEE_OFF_WORK' };
  }

  const source: PositionSource =
    input.source === 'gps' || input.source === 'sensor' ? input.source : 'simulator';

  const officeX =
    typeof input.officeX === 'number' && Number.isFinite(input.officeX)
      ? Number(clamp(input.officeX, 2, 98).toFixed(2))
      : null;
  const officeY =
    typeof input.officeY === 'number' && Number.isFinite(input.officeY)
      ? Number(clamp(input.officeY, 2, 98).toFixed(2))
      : null;
  const zoneName = input.zoneName ? String(input.zoneName).trim().slice(0, 80) : null;
  const lat =
    typeof input.lat === 'number' && Number.isFinite(input.lat)
      ? Number(input.lat.toFixed(6))
      : null;
  const lng =
    typeof input.lng === 'number' && Number.isFinite(input.lng)
      ? Number(input.lng.toFixed(6))
      : null;

  const nowIso = new Date().toISOString();

  db.prepare(
    `INSERT INTO employee_positions (employee_id, office_x_pct, office_y_pct, zone_name, lat, lng, source, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(employee_id) DO UPDATE SET
       office_x_pct = COALESCE(excluded.office_x_pct, employee_positions.office_x_pct),
       office_y_pct = COALESCE(excluded.office_y_pct, employee_positions.office_y_pct),
       zone_name = excluded.zone_name,
       lat = COALESCE(excluded.lat, employee_positions.lat),
       lng = COALESCE(excluded.lng, employee_positions.lng),
       source = excluded.source,
       updated_at = excluded.updated_at`
  ).run(employeeId, officeX, officeY, zoneName, lat, lng, source, nowIso);

  db.prepare(
    `INSERT INTO location_logs (employee_id, office_x_pct, office_y_pct, zone_name, lat, lng, source, recorded_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(employeeId, officeX, officeY, zoneName, lat, lng, source, nowIso);

  // Keep history lightweight (trim beyond 5000 rows occasionally)
  if (Math.random() < 0.02) {
    db.prepare(
      `DELETE FROM location_logs WHERE id NOT IN (SELECT id FROM location_logs ORDER BY id DESC LIMIT 5000)`
    ).run();
  }

  return { recorded: true };
}

export function getLivePositions(): LivePositionItem[] {
  const db = getDb();

  const rows = db
    .prepare(
      `SELECT
        e.id AS employee_id,
        e.full_name,
        e.position,
        e.status,
        COALESCE(d.desk_code, e.desk_code) AS desk_code,
        d.computer_code,
        COALESCE(p.office_x_pct, d.x_pct) AS office_x,
        COALESCE(p.office_y_pct, d.y_pct) AS office_y,
        p.zone_name,
        p.lat,
        p.lng,
        COALESCE(p.source, 'simulator') AS source,
        p.updated_at,
        c.name AS req_client,
        c.address AS req_address
       FROM employees e
       LEFT JOIN office_desks d ON d.employee_id = e.id
       LEFT JOIN employee_positions p ON p.employee_id = e.id
       LEFT JOIN requests r ON r.assignee_id = e.id AND r.status IN ('assigned', 'in_progress')
       LEFT JOIN clients c ON c.id = r.client_id
       WHERE e.status != 'off_work'
       GROUP BY e.id
       ORDER BY e.id ASC`
    )
    .all() as Array<{
    employee_id: number;
    full_name: string;
    position: string;
    status: EmployeeStatus;
    desk_code: string;
    computer_code: string | null;
    office_x: number | null;
    office_y: number | null;
    zone_name: string | null;
    lat: number | null;
    lng: number | null;
    source: PositionSource;
    updated_at: string | null;
    req_client: string | null;
    req_address: string | null;
  }>;

  return rows.map((r) => ({
    employeeId: r.employee_id,
    fullName: r.full_name,
    position: r.position,
    status: r.status,
    deskCode: r.desk_code,
    computerCode: r.computer_code,
    officeX: r.office_x,
    officeY: r.office_y,
    zoneName: r.zone_name,
    lat: r.lat,
    lng: r.lng,
    source: r.source,
    activeRequestClient: r.req_client,
    activeRequestAddress: r.req_address,
    updatedAt: r.updated_at || new Date().toISOString(),
  }));
}

export function isSimulatorEnabled(): boolean {
  const db = getDb();
  const row = db
    .prepare("SELECT value FROM app_settings WHERE key = 'simulator_enabled'")
    .get() as { value: string } | undefined;
  return row?.value === '1';
}

export function runSimulatorTick(): number {
  const db = getDb();
  const targets = getTargetsMap();

  const zones = db
    .prepare('SELECT name, x_pct, y_pct, width_pct, height_pct FROM office_zones')
    .all() as Array<{
    name: string;
    x_pct: number;
    y_pct: number;
    width_pct: number;
    height_pct: number;
  }>;

  const employees = db
    .prepare(
      `SELECT
        e.id,
        e.status,
        d.x_pct AS desk_x,
        d.y_pct AS desk_y,
        p.office_x_pct AS cur_x,
        p.office_y_pct AS cur_y,
        p.lat AS cur_lat,
        p.lng AS cur_lng,
        c.lat AS client_lat,
        c.lng AS client_lng,
        c.name AS client_name
       FROM employees e
       LEFT JOIN office_desks d ON d.employee_id = e.id
       LEFT JOIN employee_positions p ON p.employee_id = e.id
       LEFT JOIN requests r ON r.assignee_id = e.id AND r.status IN ('assigned', 'in_progress')
       LEFT JOIN clients c ON c.id = r.client_id
       WHERE e.status != 'off_work' AND e.login != 'gps_tracker'
       GROUP BY e.id`
    )
    .all() as Array<{
    id: number;
    status: EmployeeStatus;
    desk_x: number | null;
    desk_y: number | null;
    cur_x: number | null;
    cur_y: number | null;
    cur_lat: number | null;
    cur_lng: number | null;
    client_lat: number | null;
    client_lng: number | null;
    client_name: string | null;
  }>;

  let updatedCount = 0;

  for (const emp of employees) {
    let target = targets.get(emp.id);

    if (emp.status === 'in_office') {
      const startX = emp.cur_x ?? emp.desk_x ?? 50;
      const startY = emp.cur_y ?? emp.desk_y ?? 50;

      if (!target || (Math.abs(startX - target.officeX) < 1.2 && Math.abs(startY - target.officeY) < 1.2)) {
        const shouldReturn = Boolean(emp.desk_x !== null && Math.random() < 0.4 && !target?.returningToDesk);
        if (shouldReturn && emp.desk_x !== null && emp.desk_y !== null) {
          target = {
            officeX: emp.desk_x,
            officeY: emp.desk_y,
            zoneName: null,
            lat: OFFICE_TASHKENT_COORDS.lat,
            lng: OFFICE_TASHKENT_COORDS.lng,
            returningToDesk: true,
          };
        } else if (zones.length > 0) {
          const z = zones[Math.floor(Math.random() * zones.length)];
          target = {
            officeX: z.x_pct + 4 + Math.random() * Math.max(2, z.width_pct - 8),
            officeY: z.y_pct + 6 + Math.random() * Math.max(2, z.height_pct - 10),
            zoneName: z.name,
            lat: OFFICE_TASHKENT_COORDS.lat,
            lng: OFFICE_TASHKENT_COORDS.lng,
            returningToDesk: false,
          };
        } else {
          target = {
            officeX: 10 + Math.random() * 80,
            officeY: 10 + Math.random() * 80,
            zoneName: null,
            lat: OFFICE_TASHKENT_COORDS.lat,
            lng: OFFICE_TASHKENT_COORDS.lng,
            returningToDesk: false,
          };
        }
        targets.set(emp.id, target);
      }

      const nextX = moveTowards(startX, target.officeX, 6.5);
      const nextY = moveTowards(startY, target.officeY, 6.5);

      // Determine current zone label from position
      const zoneAtPos = zones.find(
        (z) =>
          nextX >= z.x_pct &&
          nextX <= z.x_pct + z.width_pct &&
          nextY >= z.y_pct &&
          nextY <= z.y_pct + z.height_pct
      );

      const res = recordPositionUpdate({
        employeeId: emp.id,
        source: 'simulator',
        officeX: nextX,
        officeY: nextY,
        zoneName: zoneAtPos ? zoneAtPos.name : target.zoneName,
        lat: OFFICE_TASHKENT_COORDS.lat,
        lng: OFFICE_TASHKENT_COORDS.lng,
      });
      if (res.recorded) updatedCount++;
    } else if (emp.status === 'out_of_office') {
      const startLat = emp.cur_lat ?? OFFICE_TASHKENT_COORDS.lat;
      const startLng = emp.cur_lng ?? OFFICE_TASHKENT_COORDS.lng;

      // Drive toward assigned request client if available, else wander randomly in Tashkent
      if (emp.client_lat !== null && emp.client_lng !== null) {
        if (!target || Math.abs(startLat - emp.client_lat) > 0.0002 || Math.abs(startLng - emp.client_lng) > 0.0002) {
          target = {
            officeX: 50,
            officeY: 50,
            zoneName: emp.client_name || null,
            lat: emp.client_lat,
            lng: emp.client_lng,
          };
          targets.set(emp.id, target);
        } else {
          // Arrived at client — small drift around destination
          target = {
            officeX: 50,
            officeY: 50,
            zoneName: emp.client_name || null,
            lat: emp.client_lat + (Math.random() - 0.5) * 0.002,
            lng: emp.client_lng + (Math.random() - 0.5) * 0.002,
          };
          targets.set(emp.id, target);
        }
      } else if (!target || (Math.abs(startLat - target.lat) < 0.0008 && Math.abs(startLng - target.lng) < 0.0008)) {
        // Random walk route across central Tashkent
        target = {
          officeX: 50,
          officeY: 50,
          zoneName: null,
          lat: OFFICE_TASHKENT_COORDS.lat + (Math.random() - 0.5) * 0.045,
          lng: OFFICE_TASHKENT_COORDS.lng + (Math.random() - 0.5) * 0.06,
        };
        targets.set(emp.id, target);
      }

      const nextLat = moveTowards(startLat, target.lat, 0.0022);
      const nextLng = moveTowards(startLng, target.lng, 0.0028);

      const res = recordPositionUpdate({
        employeeId: emp.id,
        source: 'simulator',
        lat: nextLat,
        lng: nextLng,
        zoneName: emp.client_name || null,
      });
      if (res.recorded) updatedCount++;
    }
  }

  return updatedCount;
}

export function setSimulatorEnabled(enabled: boolean): { enabled: boolean } {
  const db = getDb();
  db.prepare(
    `INSERT INTO app_settings (key, value, updated_at)
     VALUES ('simulator_enabled', ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
  ).run(enabled ? '1' : '0');

  if (enabled) {
    if (!globalForSim.__officeCrmSimTimer) {
      // Run an immediate tick so the user sees movement instantly
      runSimulatorTick();
      globalForSim.__officeCrmSimTimer = setInterval(() => {
        try {
          if (!isSimulatorEnabled()) {
            stopSimulatorTimerOnly();
            return;
          }
          runSimulatorTick();
        } catch (err) {
          console.error('Simulator tick error:', err);
        }
      }, 3000);
    }
  } else {
    stopSimulatorTimerOnly();
  }

  return { enabled };
}

function stopSimulatorTimerOnly() {
  if (globalForSim.__officeCrmSimTimer) {
    clearInterval(globalForSim.__officeCrmSimTimer);
    globalForSim.__officeCrmSimTimer = null;
  }
}

export function ensureSimulatorSyncedWithDb() {
  if (isSimulatorEnabled() && !globalForSim.__officeCrmSimTimer) {
    setSimulatorEnabled(true);
  }
}
