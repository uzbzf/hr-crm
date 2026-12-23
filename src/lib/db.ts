import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';

export type UserRole = 'admin' | 'employee';
export type EmployeeStatus = 'off_work' | 'in_office' | 'out_of_office';
export type RequestStatus = 'new' | 'assigned' | 'in_progress' | 'done';
export type OfficeZoneType =
  | 'reception'
  | 'kitchen'
  | 'meeting'
  | 'restroom'
  | 'dev_zone'
  | 'design_zone'
  | 'lounge'
  | 'server_room'
  | 'custom';

export interface OfficePlanConfig {
  hasImage: boolean;
  imageUrl: string | null;
  width: number;
  height: number;
  updatedAt: string;
}

export interface OfficeZoneItem {
  id: number;
  name: string;
  zoneType: OfficeZoneType;
  color: string;
  xPct: number;
  yPct: number;
  widthPct: number;
  heightPct: number;
  createdAt: string;
}

export interface OfficeDeskItem {
  id: number;
  deskCode: string;
  computerCode: string;
  employeeId: number | null;
  employeeName: string | null;
  employeePosition: string | null;
  employeeStatus: EmployeeStatus | null;
  xPct: number;
  yPct: number;
  createdAt: string;
  updatedAt: string;
}

export interface AttendanceRecord {
  id: number;
  employeeId: number;
  workDate: string;
  checkInAt: string | null;
  checkOutAt: string | null;
  isLate: boolean;
  lateMinutes: number;
}

export interface EmployeeAttendanceSummary {
  id: number;
  fullName: string;
  position: string;
  deskCode: string;
  computerCode: string | null;
  status: EmployeeStatus;
  checkInAt: string | null;
  checkOutAt: string | null;
  isLate: boolean;
  lateMinutes: number;
}

export type PositionSource = 'simulator' | 'gps' | 'sensor';

export interface LivePositionItem {
  employeeId: number;
  fullName: string;
  position: string;
  status: EmployeeStatus;
  deskCode: string;
  computerCode: string | null;
  officeX: number | null;
  officeY: number | null;
  zoneName: string | null;
  lat: number | null;
  lng: number | null;
  source: PositionSource;
  activeRequestClient: string | null;
  activeRequestAddress: string | null;
  updatedAt: string;
}

export interface EmployeeRow {
  id: number;
  full_name: string;
  position: string;
  login: string;
  password_hash: string;
  role: UserRole;
  desk_code: string;
  status: EmployeeStatus;
  created_at: string;
  updated_at: string;
}

export interface SafeEmployee {
  id: number;
  fullName: string;
  position: string;
  login: string;
  role: UserRole;
  deskCode: string;
  status: EmployeeStatus;
  createdAt: string;
  updatedAt: string;
}

export interface ClientItem {
  id: number;
  name: string;
  phone: string;
  address: string;
  lat: number;
  lng: number;
  createdAt: string;
}

export interface RequestItem {
  id: number;
  clientId: number;
  clientName: string;
  clientPhone: string;
  clientAddress: string;
  clientLat: number;
  clientLng: number;
  description: string;
  status: RequestStatus;
  assigneeId: number | null;
  assigneeName: string | null;
  assigneePosition: string | null;
  dueDate: string;
  createdAt: string;
  updatedAt: string;
}

const globalForDb = globalThis as unknown as {
  __officeCrmDb?: DatabaseSync;
};

function resolveDbPath(): string {
  const configured = process.env.DATABASE_PATH || './data/office-crm.db';
  return path.isAbsolute(configured)
    ? configured
    : path.join(process.cwd(), configured);
}

export function getUploadsDir(): string {
  const dir = path.join(path.dirname(resolveDbPath()), 'uploads');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function initializeSchema(db: DatabaseSync) {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS employees (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      position TEXT NOT NULL,
      login TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('admin', 'employee')),
      desk_code TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'off_work' CHECK(status IN ('off_work', 'in_office', 'out_of_office')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS clients (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      phone TEXT NOT NULL,
      address TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      client_id INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
      description TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'new' CHECK(status IN ('new', 'assigned', 'in_progress', 'done')),
      assignee_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
      due_date TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS office_plan (
      id INTEGER PRIMARY KEY CHECK(id = 1),
      image_filename TEXT,
      image_mime TEXT,
      width INTEGER NOT NULL DEFAULT 1200,
      height INTEGER NOT NULL DEFAULT 720,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS office_zones (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      zone_type TEXT NOT NULL,
      color TEXT NOT NULL DEFAULT '#6366f1',
      x_pct REAL NOT NULL,
      y_pct REAL NOT NULL,
      width_pct REAL NOT NULL,
      height_pct REAL NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS office_desks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      desk_code TEXT NOT NULL,
      computer_code TEXT NOT NULL,
      employee_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
      x_pct REAL NOT NULL,
      y_pct REAL NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS attendance_days (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      work_date TEXT NOT NULL,
      check_in_at TEXT,
      check_out_at TEXT,
      is_late INTEGER NOT NULL DEFAULT 0,
      late_minutes INTEGER NOT NULL DEFAULT 0,
      UNIQUE(employee_id, work_date)
    );

    CREATE TABLE IF NOT EXISTS leave_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      attendance_day_id INTEGER REFERENCES attendance_days(id) ON DELETE CASCADE,
      employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      work_date TEXT NOT NULL,
      reason TEXT NOT NULL CHECK(reason IN ('lunch', 'client_visit', 'personal', 'end_of_day')),
      left_at TEXT NOT NULL,
      returned_at TEXT,
      comment TEXT
    );

    CREATE TABLE IF NOT EXISTS employee_positions (
      employee_id INTEGER PRIMARY KEY REFERENCES employees(id) ON DELETE CASCADE,
      office_x_pct REAL,
      office_y_pct REAL,
      zone_name TEXT,
      lat REAL,
      lng REAL,
      source TEXT NOT NULL DEFAULT 'simulator' CHECK(source IN ('simulator', 'gps', 'sensor')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS location_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      office_x_pct REAL,
      office_y_pct REAL,
      zone_name TEXT,
      lat REAL,
      lng REAL,
      source TEXT NOT NULL DEFAULT 'simulator',
      recorded_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
}

function seedIfEmpty(db: DatabaseSync) {
  const empCount = db
    .prepare('SELECT COUNT(*) as count FROM employees')
    .get() as { count: number };

  if (empCount.count === 0) {
    const adminPassword = process.env.SEED_ADMIN_PASSWORD || 'Admin2026!';
    const employeePassword = process.env.SEED_EMPLOYEE_PASSWORD || 'Staff2026!';

    const adminHash = bcrypt.hashSync(adminPassword, 10);
    const employeeHash = bcrypt.hashSync(employeePassword, 10);

    const insertEmployee = db.prepare(`
      INSERT INTO employees (full_name, position, login, password_hash, role, desk_code, status)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    const seedEmployees: Array<[string, string, string, string, UserRole, string, EmployeeStatus]> = [
      ['Тимур Каримов', 'Руководитель веб-студии', 'admin', adminHash, 'admin', 'A-01', 'in_office'],
      ['Мадина Рахимова', 'UI/UX дизайнер', 'madina', employeeHash, 'employee', 'B-01', 'in_office'],
      ['Сардор Азимов', 'Frontend-разработчик', 'sardor', employeeHash, 'employee', 'B-02', 'in_office'],
      ['Дильноза Усманова', 'Проект-менеджер', 'dilnoza', employeeHash, 'employee', 'A-02', 'out_of_office'],
      ['Жавохир Тураев', 'Backend-разработчик', 'javohir', employeeHash, 'employee', 'B-03', 'in_office'],
      ['Алина Назарова', 'QA-инженер', 'alina', employeeHash, 'employee', 'C-01', 'off_work'],
    ];

    for (const row of seedEmployees) {
      insertEmployee.run(...row);
    }
  }

  const clientCount = db
    .prepare('SELECT COUNT(*) as count FROM clients')
    .get() as { count: number };

  if (clientCount.count === 0) {
    const insertClient = db.prepare(`
      INSERT INTO clients (name, phone, address, lat, lng)
      VALUES (?, ?, ?, ?, ?)
    `);

    const seedClients: Array<[string, string, string, number, number]> = [
      ['SilkRoad Coffee', '+998 90 100 11 22', 'г. Ташкент, ул. Амира Темура, 107Б', 41.3385, 69.2846],
      ['Samarkand Textile Hub', '+998 90 200 33 44', 'г. Ташкент, ул. Навои, 24', 41.3212, 69.2528],
      ['Navruz Med Clinic', '+998 93 300 55 66', 'г. Ташкент, ул. Шахрисабз, 38', 41.3075, 69.2797],
      ['Chorsu Craft Market', '+998 94 400 77 88', 'г. Ташкент, пл. Чорсу, 12', 41.3265, 69.2351],
      ['Tashkent EduTech', '+998 99 500 99 00', 'г. Ташкент, пр-т Бунедкор, 52', 41.2784, 69.2165],
    ];

    for (const row of seedClients) {
      insertClient.run(...row);
    }
  }

  const requestCount = db
    .prepare('SELECT COUNT(*) as count FROM requests')
    .get() as { count: number };

  if (requestCount.count === 0) {
    const getEmpId = (login: string): number | null => {
      const row = db
        .prepare('SELECT id FROM employees WHERE login = ?')
        .get(login) as { id: number } | undefined;
      return row ? row.id : null;
    };

    const clients = db
      .prepare('SELECT id FROM clients ORDER BY id ASC')
      .all() as Array<{ id: number }>;

    if (clients.length >= 5) {
      const insertRequest = db.prepare(`
        INSERT INTO requests (client_id, description, status, assignee_id, due_date)
        VALUES (?, ?, ?, ?, ?)
      `);

      const seedRequests: Array<[number, string, RequestStatus, number | null, string]> = [
        [
          clients[0].id,
          'Разработка лендинга и интерактивного QR-меню для сети кофеен в центре Ташкента',
          'in_progress',
          getEmpId('sardor'),
          '2026-12-22',
        ],
        [
          clients[1].id,
          'Редизайн корпоративного каталога и настройка двуязычной версии (RU / UZ)',
          'assigned',
          getEmpId('madina'),
          '2026-12-25',
        ],
        [
          clients[2].id,
          'Интеграция онлайн-записи к врачам и выезд на настройку планшетов на ресепшене',
          'new',
          null,
          '2026-12-28',
        ],
        [
          clients[3].id,
          'Оптимизация скорости загрузки интернет-магазина и тестирование корзины',
          'done',
          getEmpId('alina'),
          '2026-12-15',
        ],
        [
          clients[4].id,
          'Разработка личного кабинета студента и API расписания занятий',
          'in_progress',
          getEmpId('javohir'),
          '2026-12-30',
        ],
      ];

      for (const row of seedRequests) {
        insertRequest.run(...row);
      }
    }
  }

  // Ensure office_plan singleton row exists
  const planRow = db
    .prepare('SELECT id FROM office_plan WHERE id = 1')
    .get() as { id: number } | undefined;
  if (!planRow) {
    db.prepare(
      'INSERT INTO office_plan (id, image_filename, image_mime, width, height) VALUES (1, NULL, NULL, 1200, 720)'
    ).run();
  }

  // Auto-generate a 11-desk office plan with zones if empty
  const zoneCount = db
    .prepare('SELECT COUNT(*) as count FROM office_zones')
    .get() as { count: number };
  const deskCount = db
    .prepare('SELECT COUNT(*) as count FROM office_desks')
    .get() as { count: number };

  if (zoneCount.count === 0 && deskCount.count === 0) {
    generateRandomOfficeLayout(db, false);
  }

  // Ensure dedicated smartphone GPS-tracked employee exists
  const gpsEmp = db
    .prepare('SELECT id FROM employees WHERE login = ?')
    .get('gps_tracker') as { id: number } | undefined;

  if (!gpsEmp) {
    const employeePassword = process.env.SEED_EMPLOYEE_PASSWORD || '123';
    const hash = bcrypt.hashSync(employeePassword, 10);
    db.prepare(`
      INSERT INTO employees (full_name, position, login, password_hash, role, desk_code, status)
      VALUES (?, ?, ?, ?, 'employee', ?, 'off_work')
    `).run('Рустам Холматов', 'Полевой специалист (GPS)', 'gps_tracker', hash, 'M-01');
  }
}

interface LayoutPreset {
  zones: Array<{
    name: string;
    zoneType: OfficeZoneType;
    color: string;
    xPct: number;
    yPct: number;
    widthPct: number;
    heightPct: number;
  }>;
  desks: Array<{
    deskCode: string;
    computerCode: string;
    xPct: number;
    yPct: number;
  }>;
}

const OFFICE_LAYOUT_PRESETS: LayoutPreset[] = [
  {
    zones: [
      { name: 'Ресепшн', zoneType: 'reception', color: '#06b6d4', xPct: 3, yPct: 5, widthPct: 20, heightPct: 26 },
      { name: 'Переговорная', zoneType: 'meeting', color: '#8b5cf6', xPct: 26, yPct: 5, widthPct: 28, heightPct: 26 },
      { name: 'Кухня', zoneType: 'kitchen', color: '#f59e0b', xPct: 57, yPct: 5, widthPct: 22, heightPct: 26 },
      { name: 'Уборная', zoneType: 'restroom', color: '#64748b', xPct: 82, yPct: 5, widthPct: 15, heightPct: 22 },
      { name: 'Зона разработки', zoneType: 'dev_zone', color: '#6366f1', xPct: 3, yPct: 37, widthPct: 51, heightPct: 57 },
      { name: 'Зона дизайна', zoneType: 'design_zone', color: '#ec4899', xPct: 57, yPct: 37, widthPct: 23, heightPct: 38 },
      { name: 'Зона отдыха', zoneType: 'lounge', color: '#10b981', xPct: 82, yPct: 32, widthPct: 15, heightPct: 43 },
      { name: 'Серверная', zoneType: 'server_room', color: '#ef4444', xPct: 57, yPct: 79, widthPct: 40, heightPct: 15 },
    ],
    desks: [
      { deskCode: 'A-01', computerCode: 'ПК-01', xPct: 13, yPct: 18 },
      { deskCode: 'B-01', computerCode: 'ПК-02', xPct: 12, yPct: 50 },
      { deskCode: 'B-02', computerCode: 'ПК-03', xPct: 28, yPct: 50 },
      { deskCode: 'B-03', computerCode: 'ПК-04', xPct: 44, yPct: 50 },
      { deskCode: 'B-04', computerCode: 'ПК-05', xPct: 12, yPct: 68 },
      { deskCode: 'B-05', computerCode: 'ПК-06', xPct: 28, yPct: 68 },
      { deskCode: 'B-06', computerCode: 'ПК-07', xPct: 44, yPct: 68 },
      { deskCode: 'B-07', computerCode: 'ПК-08', xPct: 20, yPct: 84 },
      { deskCode: 'B-08', computerCode: 'ПК-09', xPct: 37, yPct: 84 },
      { deskCode: 'C-01', computerCode: 'ПК-10', xPct: 68, yPct: 49 },
      { deskCode: 'C-02', computerCode: 'ПК-11', xPct: 68, yPct: 64 },
    ],
  },
  {
    zones: [
      { name: 'Зона разработки', zoneType: 'dev_zone', color: '#6366f1', xPct: 3, yPct: 5, widthPct: 48, heightPct: 56 },
      { name: 'Зона дизайна', zoneType: 'design_zone', color: '#ec4899', xPct: 54, yPct: 5, widthPct: 24, heightPct: 56 },
      { name: 'Серверная', zoneType: 'server_room', color: '#ef4444', xPct: 81, yPct: 5, widthPct: 16, heightPct: 26 },
      { name: 'Уборная', zoneType: 'restroom', color: '#64748b', xPct: 81, yPct: 35, widthPct: 16, heightPct: 26 },
      { name: 'Ресепшн', zoneType: 'reception', color: '#06b6d4', xPct: 3, yPct: 66, widthPct: 22, heightPct: 28 },
      { name: 'Переговорная', zoneType: 'meeting', color: '#8b5cf6', xPct: 28, yPct: 66, widthPct: 28, heightPct: 28 },
      { name: 'Кухня', zoneType: 'kitchen', color: '#f59e0b', xPct: 59, yPct: 66, widthPct: 20, heightPct: 28 },
      { name: 'Зона отдыха', zoneType: 'lounge', color: '#10b981', xPct: 82, yPct: 66, widthPct: 15, heightPct: 28 },
    ],
    desks: [
      { deskCode: 'A-01', computerCode: 'ПК-01', xPct: 14, yPct: 80 },
      { deskCode: 'B-01', computerCode: 'ПК-02', xPct: 12, yPct: 19 },
      { deskCode: 'B-02', computerCode: 'ПК-03', xPct: 27, yPct: 19 },
      { deskCode: 'B-03', computerCode: 'ПК-04', xPct: 42, yPct: 19 },
      { deskCode: 'B-04', computerCode: 'ПК-05', xPct: 12, yPct: 36 },
      { deskCode: 'B-05', computerCode: 'ПК-06', xPct: 27, yPct: 36 },
      { deskCode: 'B-06', computerCode: 'ПК-07', xPct: 42, yPct: 36 },
      { deskCode: 'B-07', computerCode: 'ПК-08', xPct: 20, yPct: 51 },
      { deskCode: 'B-08', computerCode: 'ПК-09', xPct: 36, yPct: 51 },
      { deskCode: 'C-01', computerCode: 'ПК-10', xPct: 66, yPct: 23 },
      { deskCode: 'C-02', computerCode: 'ПК-11', xPct: 66, yPct: 44 },
    ],
  },
  {
    zones: [
      { name: 'Переговорная', zoneType: 'meeting', color: '#8b5cf6', xPct: 3, yPct: 5, widthPct: 25, heightPct: 40 },
      { name: 'Кухня', zoneType: 'kitchen', color: '#f59e0b', xPct: 3, yPct: 50, widthPct: 25, heightPct: 24 },
      { name: 'Уборная', zoneType: 'restroom', color: '#64748b', xPct: 3, yPct: 78, widthPct: 14, heightPct: 16 },
      { name: 'Серверная', zoneType: 'server_room', color: '#ef4444', xPct: 19, yPct: 78, widthPct: 9, heightPct: 16 },
      { name: 'Зона разработки', zoneType: 'dev_zone', color: '#6366f1', xPct: 31, yPct: 5, widthPct: 43, heightPct: 62 },
      { name: 'Зона дизайна', zoneType: 'design_zone', color: '#ec4899', xPct: 77, yPct: 5, widthPct: 20, heightPct: 62 },
      { name: 'Ресепшн', zoneType: 'reception', color: '#06b6d4', xPct: 31, yPct: 71, widthPct: 32, heightPct: 23 },
      { name: 'Зона отдыха', zoneType: 'lounge', color: '#10b981', xPct: 66, yPct: 71, widthPct: 31, heightPct: 23 },
    ],
    desks: [
      { deskCode: 'A-01', computerCode: 'ПК-01', xPct: 47, yPct: 83 },
      { deskCode: 'B-01', computerCode: 'ПК-02', xPct: 39, yPct: 19 },
      { deskCode: 'B-02', computerCode: 'ПК-03', xPct: 53, yPct: 19 },
      { deskCode: 'B-03', computerCode: 'ПК-04', xPct: 66, yPct: 19 },
      { deskCode: 'B-04', computerCode: 'ПК-05', xPct: 39, yPct: 38 },
      { deskCode: 'B-05', computerCode: 'ПК-06', xPct: 53, yPct: 38 },
      { deskCode: 'B-06', computerCode: 'ПК-07', xPct: 66, yPct: 38 },
      { deskCode: 'B-07', computerCode: 'ПК-08', xPct: 45, yPct: 56 },
      { deskCode: 'B-08', computerCode: 'ПК-09', xPct: 60, yPct: 56 },
      { deskCode: 'C-01', computerCode: 'ПК-10', xPct: 87, yPct: 24 },
      { deskCode: 'C-02', computerCode: 'ПК-11', xPct: 87, yPct: 48 },
    ],
  },
];

export function generateRandomOfficeLayout(db: DatabaseSync, shuffleEmployees = true) {
  const preset =
    OFFICE_LAYOUT_PRESETS[Math.floor(Math.random() * OFFICE_LAYOUT_PRESETS.length)];

  // Keep a gentle random jitter so consecutive generations feel unique while staying inside zones
  const jitter = () => (shuffleEmployees ? Number(((Math.random() - 0.5) * 2.2).toFixed(2)) : 0);

  db.prepare('DELETE FROM office_zones').run();
  db.prepare('DELETE FROM office_desks').run();

  const insertZone = db.prepare(`
    INSERT INTO office_zones (name, zone_type, color, x_pct, y_pct, width_pct, height_pct)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  for (const z of preset.zones) {
    insertZone.run(z.name, z.zoneType, z.color, z.xPct, z.yPct, z.widthPct, z.heightPct);
  }

  const employees = db
    .prepare('SELECT id FROM employees ORDER BY role ASC, id ASC')
    .all() as Array<{ id: number }>;

  const empIds = employees.map((e) => e.id);
  if (shuffleEmployees && empIds.length > 1) {
    for (let i = empIds.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [empIds[i], empIds[j]] = [empIds[j], empIds[i]];
    }
  }

  const insertDesk = db.prepare(`
    INSERT INTO office_desks (desk_code, computer_code, employee_id, x_pct, y_pct)
    VALUES (?, ?, ?, ?, ?)
  `);

  preset.desks.forEach((d, idx) => {
    const employeeId = idx < empIds.length ? empIds[idx] : null;
    const xPct = Math.min(95, Math.max(5, Number((d.xPct + jitter()).toFixed(2))));
    const yPct = Math.min(95, Math.max(5, Number((d.yPct + jitter()).toFixed(2))));
    insertDesk.run(d.deskCode, d.computerCode, employeeId, xPct, yPct);
  });

  db.prepare("UPDATE office_plan SET updated_at = datetime('now') WHERE id = 1").run();
}

export function getDb(): DatabaseSync {
  if (!globalForDb.__officeCrmDb) {
    const dbPath = resolveDbPath();
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    const db = new DatabaseSync(dbPath);
    initializeSchema(db);
    seedIfEmpty(db);
    globalForDb.__officeCrmDb = db;
  }
  return globalForDb.__officeCrmDb;
}

export function toSafeEmployee(row: EmployeeRow): SafeEmployee {
  return {
    id: row.id,
    fullName: row.full_name,
    position: row.position,
    login: row.login,
    role: row.role,
    deskCode: row.desk_code,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
