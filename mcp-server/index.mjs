import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');

const STUDIO_TIMEZONE = 'Asia/Tashkent';
const PLACEHOLDER_KEYS = new Set([
  '',
  'your-secret-mcp-key-here',
  'change-me-to-your-secret-mcp-key',
  'ВСТАВЬТЕ_СЮДА_ВАШ_КЛЮЧ',
]);

function readEnvFile(filePath) {
  const vars = {};
  if (!fs.existsSync(filePath)) return vars;
  const content = fs.readFileSync(filePath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    vars[key] = val;
  }
  return vars;
}

const localMcpEnv = readEnvFile(path.join(__dirname, '.env'));
const rootEnvLocal = readEnvFile(path.join(PROJECT_ROOT, '.env.local'));

function getExpectedSecretKey() {
  // Expected key is configured in mcp-server/.env or project root .env.local
  const candidate = localMcpEnv.MCP_API_KEY || rootEnvLocal.MCP_API_KEY || '';
  return candidate.trim();
}

function getProvidedSecretKey() {
  return (process.env.MCP_API_KEY || '').trim();
}

function timingSafeEquals(a, b) {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function checkAuthorization() {
  const expected = getExpectedSecretKey();
  if (!expected || PLACEHOLDER_KEYS.has(expected)) {
    return {
      ok: false,
      message:
        'Ошибка доступа: на сервере не задан секретный ключ MCP_API_KEY. Добавьте MCP_API_KEY в файл mcp-server/.env или в .env.local в корне проекта.',
    };
  }

  const provided = getProvidedSecretKey();
  if (!provided || PLACEHOLDER_KEYS.has(provided)) {
    return {
      ok: false,
      message:
        'Ошибка доступа: не передан секретный ключ MCP_API_KEY. Без ключа сервер никого не пускает. Укажите ваш ключ в настройках MCP-сервера.',
    };
  }

  if (!timingSafeEquals(provided, expected)) {
    return {
      ok: false,
      message:
        'Ошибка доступа: неверный секретный ключ MCP_API_KEY. Доступ запрещён.',
    };
  }

  return { ok: true };
}

function resolveDbPath() {
  const configured =
    localMcpEnv.DATABASE_PATH ||
    rootEnvLocal.DATABASE_PATH ||
    './data/office-crm.db';
  if (path.isAbsolute(configured)) return configured;
  if (localMcpEnv.DATABASE_PATH) {
    return path.resolve(__dirname, configured);
  }
  return path.resolve(PROJECT_ROOT, configured);
}

function openDatabase() {
  const dbPath = resolveDbPath();
  if (!fs.existsSync(dbPath)) {
    throw new Error(
      `База данных не найдена по пути: ${dbPath}. Сначала запустите проект «Офис-CRM».`
    );
  }
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  return db;
}

function getTashkentDateString(date = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: STUDIO_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(date);
}

function formatTimeTashkent(isoString) {
  if (!isoString) return '—';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('ru-RU', {
    timeZone: STUDIO_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(d);
}

function formatMinutesHuman(totalMinutes) {
  const safe = Math.max(0, Math.round(totalMinutes));
  const hours = Math.floor(safe / 60);
  const mins = safe % 60;
  if (hours > 0 && mins > 0) return `${hours} ч ${mins} мин`;
  if (hours > 0) return `${hours} ч`;
  return `${mins} мин`;
}

function statusLabelRu(status) {
  if (status === 'in_office') return 'В офисе';
  if (status === 'out_of_office') return 'Вне офиса';
  return 'Не на работе';
}

function okText(payload) {
  return {
    content: [
      {
        type: 'text',
        text: typeof payload === 'string' ? payload : JSON.stringify(payload, null, 2),
      },
    ],
  };
}

function errorText(message) {
  return {
    isError: true,
    content: [{ type: 'text', text: message }],
  };
}

function tableExists(db, name) {
  const row = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?")
    .get(name);
  return Boolean(row);
}

function calculateDayMinutes(checkInAt, checkOutAt, leaves) {
  if (!checkInAt) return { inOfficeMinutes: 0, outOfOfficeMinutes: 0 };
  const startMs = new Date(checkInAt).getTime();
  const endMs = checkOutAt ? new Date(checkOutAt).getTime() : Date.now();
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    return { inOfficeMinutes: 0, outOfOfficeMinutes: 0 };
  }

  let outMs = 0;
  for (const lv of leaves) {
    const lStart = new Date(lv.left_at).getTime();
    const lEnd = lv.returned_at ? new Date(lv.returned_at).getTime() : endMs;
    if (!Number.isFinite(lStart) || !Number.isFinite(lEnd)) continue;
    const clampedStart = Math.max(startMs, lStart);
    const clampedEnd = Math.min(endMs, lEnd);
    if (clampedEnd > clampedStart) outMs += clampedEnd - clampedStart;
  }

  const totalMinutes = Math.round((endMs - startMs) / 60000);
  const outOfOfficeMinutes = Math.min(totalMinutes, Math.round(outMs / 60000));
  const inOfficeMinutes = Math.max(0, totalMinutes - outOfOfficeMinutes);
  return { inOfficeMinutes, outOfOfficeMinutes };
}

function withAuth(handler) {
  return async (args) => {
    const auth = checkAuthorization();
    if (!auth.ok) {
      return errorText(auth.message);
    }
    try {
      const db = openDatabase();
      try {
        return await handler(db, args || {});
      } finally {
        db.close();
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return errorText(`Ошибка при выполнении операции: ${message}`);
    }
  };
}

const server = new McpServer({
  name: 'office-crm',
  version: '1.0.0',
});

// 1. Показать, где сейчас все сотрудники и в каком статусе
server.tool(
  'get_employees_locations',
  'Показать, где сейчас находятся все сотрудники офиса, в каком они статусе и чем заняты.',
  {},
  withAuth(async (db) => {
    const hasPos = tableExists(db, 'employee_positions');
    const hasDesks = tableExists(db, 'office_desks');

    const sql = `
      SELECT
        e.id,
        e.full_name,
        e.position,
        e.role,
        e.status,
        ${hasDesks ? 'COALESCE(d.desk_code, e.desk_code)' : 'e.desk_code'} AS desk_code,
        ${hasDesks ? 'd.computer_code' : 'NULL'} AS computer_code,
        ${hasPos ? 'p.office_x_pct' : 'NULL'} AS office_x,
        ${hasPos ? 'p.office_y_pct' : 'NULL'} AS office_y,
        ${hasPos ? 'p.zone_name' : 'NULL'} AS zone_name,
        ${hasPos ? 'p.lat' : 'NULL'} AS lat,
        ${hasPos ? 'p.lng' : 'NULL'} AS lng,
        ${hasPos ? 'p.source' : 'NULL'} AS source,
        ${hasPos ? 'p.updated_at' : 'NULL'} AS pos_updated_at,
        c.name AS active_request_client
      FROM employees e
      ${hasDesks ? 'LEFT JOIN office_desks d ON d.employee_id = e.id' : ''}
      ${hasPos ? 'LEFT JOIN employee_positions p ON p.employee_id = e.id' : ''}
      LEFT JOIN requests r ON r.assignee_id = e.id AND r.status IN ('assigned', 'in_progress')
      LEFT JOIN clients c ON c.id = r.client_id
      GROUP BY e.id
      ORDER BY e.role ASC, e.id ASC
    `;

    const rows = db.prepare(sql).all();
    const list = rows.map((r) => {
      let locationDescription = 'Не на работе (геолокация остановлена)';
      if (r.status === 'in_office') {
        locationDescription = r.zone_name
          ? `В офисе • зона «${r.zone_name}»`
          : `В офисе • рабочее место ${r.desk_code}`;
      } else if (r.status === 'out_of_office') {
        locationDescription = r.active_request_client
          ? `Вне офиса • выезд к клиенту «${r.active_request_client}»`
          : 'Вне офиса • в пути по городу';
      }

      return {
        id: r.id,
        fullName: r.full_name,
        position: r.position,
        status: statusLabelRu(r.status),
        desk: r.computer_code ? `${r.desk_code} / ${r.computer_code}` : r.desk_code,
        location: locationDescription,
        coords:
          r.status === 'out_of_office' && r.lat !== null && r.lng !== null
            ? { lat: r.lat, lng: r.lng }
            : null,
        officeCoordsPct:
          r.status === 'in_office' && r.office_x !== null && r.office_y !== null
            ? { xPct: r.office_x, yPct: r.office_y }
            : null,
        source: r.source || null,
        updatedAt: r.pos_updated_at || null,
      };
    });

    return okText({ total: list.length, employees: list });
  })
);

// 2. Найти сотрудника по имени
server.tool(
  'find_employee_by_name',
  'Найти сотрудника по имени, фамилии, должности или логину.',
  {
    query: z.string().min(1, 'Введите имя или часть имени сотрудника'),
  },
  withAuth(async (db, { query }) => {
    const q = String(query || '').trim().toLowerCase();
    if (!q) {
      return errorText('Ошибка: поисковый запрос пуст. Укажите имя сотрудника.');
    }

    // Filter in JS because SQLite's built-in LOWER() is ASCII-only (breaks Cyrillic)
    const allRows = db
      .prepare(
        `SELECT id, full_name, position, login, role, desk_code, status
         FROM employees
         ORDER BY id ASC`
      )
      .all();

    const rows = allRows.filter(
      (r) =>
        String(r.full_name || '').toLowerCase().includes(q) ||
        String(r.position || '').toLowerCase().includes(q) ||
        String(r.login || '').toLowerCase().includes(q)
    );

    if (rows.length === 0) {
      return errorText(`Сотрудник по запросу «${query}» не найден.`);
    }

    return okText({
      found: rows.length,
      employees: rows.map((r) => ({
        id: r.id,
        fullName: r.full_name,
        position: r.position,
        login: r.login,
        role: r.role === 'admin' ? 'Администратор' : 'Сотрудник',
        deskCode: r.desk_code,
        status: statusLabelRu(r.status),
      })),
    });
  })
);

// 3. Показать, кто сегодня опоздал и на сколько минут
server.tool(
  'get_today_late_employees',
  'Показать, кто из сотрудников сегодня опоздал (приход после 09:05) и на сколько минут, а также кто ещё не отметился.',
  {},
  withAuth(async (db) => {
    const workDate = getTashkentDateString();

    const rows = db
      .prepare(
        `SELECT
          e.id,
          e.full_name,
          e.position,
          a.check_in_at,
          a.is_late,
          a.late_minutes
         FROM employees e
         LEFT JOIN attendance_days a ON a.employee_id = e.id AND a.work_date = ?
         WHERE e.role = 'employee'
         ORDER BY e.id ASC`
      )
      .all(workDate);

    const late = [];
    const notCheckedIn = [];

    for (const r of rows) {
      if (!r.check_in_at) {
        notCheckedIn.push({
          id: r.id,
          fullName: r.full_name,
          position: r.position,
        });
      } else if (r.is_late || r.late_minutes > 0) {
        late.push({
          id: r.id,
          fullName: r.full_name,
          position: r.position,
          checkInTime: formatTimeTashkent(r.check_in_at),
          lateMinutes: r.late_minutes,
        });
      }
    }

    return okText({
      date: workDate,
      lateCount: late.length,
      lateEmployees: late,
      notCheckedInCount: notCheckedIn.length,
      notCheckedInEmployees: notCheckedIn,
    });
  })
);

// 4. Сводка прихода и ухода за период
server.tool(
  'get_attendance_summary',
  'Показать сводку прихода, ухода, опозданий и часов в офисе / вне офиса за выбранный период (даты YYYY-MM-DD).',
  {
    from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Дата "from" должна быть в формате YYYY-MM-DD'),
    to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Дата "to" должна быть в формате YYYY-MM-DD'),
  },
  withAuth(async (db, { from, to }) => {
    if (from > to) {
      return errorText(
        `Ошибка: дата начала (${from}) не может быть позже даты окончания (${to}).`
      );
    }

    const employees = db
      .prepare("SELECT id, full_name FROM employees WHERE role = 'employee' ORDER BY id ASC")
      .all();

    const attRows = db
      .prepare(
        `SELECT a.employee_id, e.full_name, a.work_date, a.check_in_at, a.check_out_at, a.is_late, a.late_minutes
         FROM attendance_days a
         JOIN employees e ON e.id = a.employee_id
         WHERE a.work_date >= ? AND a.work_date <= ?
         ORDER BY a.work_date ASC, e.id ASC`
      )
      .all(from, to);

    const hasLeaves = tableExists(db, 'leave_events');
    const leaveRows = hasLeaves
      ? db
          .prepare(
            `SELECT employee_id, work_date, left_at, returned_at
             FROM leave_events
             WHERE work_date >= ? AND work_date <= ?`
          )
          .all(from, to)
      : [];

    const leavesByKey = new Map();
    for (const lv of leaveRows) {
      const key = `${lv.employee_id}_${lv.work_date}`;
      const list = leavesByKey.get(key) || [];
      list.push(lv);
      leavesByKey.set(key, list);
    }

    const summaryMap = new Map();
    for (const emp of employees) {
      summaryMap.set(emp.id, {
        employeeId: emp.id,
        fullName: emp.full_name,
        daysWorked: 0,
        lateCount: 0,
        inOfficeMinutes: 0,
        outOfOfficeMinutes: 0,
      });
    }

    const daily = [];
    for (const row of attRows) {
      const key = `${row.employee_id}_${row.work_date}`;
      const leaves = leavesByKey.get(key) || [];
      const { inOfficeMinutes, outOfOfficeMinutes } = calculateDayMinutes(
        row.check_in_at,
        row.check_out_at,
        leaves
      );

      daily.push({
        date: row.work_date,
        fullName: row.full_name,
        checkIn: formatTimeTashkent(row.check_in_at),
        checkOut: formatTimeTashkent(row.check_out_at),
        lateMinutes: row.late_minutes || 0,
        inOffice: formatMinutesHuman(inOfficeMinutes),
        outOfOffice: formatMinutesHuman(outOfOfficeMinutes),
      });

      if (!summaryMap.has(row.employee_id)) {
        summaryMap.set(row.employee_id, {
          employeeId: row.employee_id,
          fullName: row.full_name,
          daysWorked: 0,
          lateCount: 0,
          inOfficeMinutes: 0,
          outOfOfficeMinutes: 0,
        });
      }
      const s = summaryMap.get(row.employee_id);
      if (row.check_in_at) s.daysWorked += 1;
      if (row.is_late || row.late_minutes > 0) s.lateCount += 1;
      s.inOfficeMinutes += inOfficeMinutes;
      s.outOfOfficeMinutes += outOfOfficeMinutes;
    }

    const summary = Array.from(summaryMap.values()).map((s) => ({
      fullName: s.fullName,
      daysWorked: s.daysWorked,
      lateCount: s.lateCount,
      inOffice: formatMinutesHuman(s.inOfficeMinutes),
      outOfOffice: formatMinutesHuman(s.outOfOfficeMinutes),
    }));

    return okText({
      period: { from, to },
      summary,
      daily,
    });
  })
);

// 5. Назначить заявку свободному сотруднику в офисе
server.tool(
  'assign_request_to_free_employee',
  'Назначить заявку (по её ID) самому свободному сотруднику, который сейчас находится в статусе «В офисе».',
  {
    requestId: z.number().int().positive('Укажите положительный числовой ID заявки'),
  },
  withAuth(async (db, { requestId }) => {
    const req = db
      .prepare(
        `SELECT r.id, r.description, r.status, c.name AS client_name
         FROM requests r
         JOIN clients c ON c.id = r.client_id
         WHERE r.id = ?`
      )
      .get(requestId);

    if (!req) {
      return errorText(`Ошибка: заявка с ID #${requestId} не найдена.`);
    }

    if (req.status === 'done') {
      return errorText(
        `Ошибка: заявка #${requestId} (${req.client_name}) уже выполнена и не может быть переназначена.`
      );
    }

    // Find in-office employees ordered by fewest active requests
    const freeEmployees = db
      .prepare(
        `SELECT
          e.id,
          e.full_name,
          e.position,
          e.desk_code,
          COUNT(r.id) AS active_requests
         FROM employees e
         LEFT JOIN requests r
           ON r.assignee_id = e.id AND r.status IN ('assigned', 'in_progress')
         WHERE e.role = 'employee' AND e.status = 'in_office'
         GROUP BY e.id
         ORDER BY active_requests ASC, e.id ASC`
      )
      .all();

    if (freeEmployees.length === 0) {
      return errorText(
        'Не удалось назначить заявку: сейчас нет ни одного сотрудника со статусом «В офисе».'
      );
    }

    const chosen = freeEmployees[0];

    db.prepare(
      `UPDATE requests
       SET assignee_id = ?, status = 'assigned', updated_at = datetime('now')
       WHERE id = ?`
    ).run(chosen.id, requestId);

    return okText({
      message: `Заявка #${requestId} (${req.client_name}) успешно назначена сотруднику ${chosen.full_name}.`,
      request: {
        id: requestId,
        client: req.client_name,
        description: req.description,
        newStatus: 'assigned',
      },
      assignee: {
        id: chosen.id,
        fullName: chosen.full_name,
        position: chosen.position,
        deskCode: chosen.desk_code,
        previousActiveRequests: Number(chosen.active_requests),
      },
    });
  })
);

const transport = new StdioServerTransport();
await server.connect(transport);
