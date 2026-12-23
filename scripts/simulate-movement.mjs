/**
 * Movement Simulator control script for Office-CRM.
 *
 * Usage:
 *   node scripts/simulate-movement.mjs on      -> Enable 3s movement simulation
 *   node scripts/simulate-movement.mjs off     -> Disable movement simulation
 *   node scripts/simulate-movement.mjs toggle  -> Toggle simulation ON/OFF
 *   node scripts/simulate-movement.mjs status  -> Check current simulator status
 *
 * All simulated positions go through the exact same server ingestion pipeline
 * (`/api/telemetry/position`) used by real sensors and mobile phone GPS.
 */

import fs from 'node:fs';
import path from 'node:path';

function loadEnvLocal() {
  const envPath = path.join(process.cwd(), '.env.local');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim();
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

loadEnvLocal();

const BASE_URL = process.env.CRM_BASE_URL || 'http://127.0.0.1:3050';
const SENSOR_KEY = process.env.SENSOR_API_KEY || '';
const action = (process.argv[2] || 'toggle').toLowerCase();

if (!SENSOR_KEY) {
  console.error('SENSOR_API_KEY is missing in .env.local');
  process.exit(1);
}

async function run() {
  const headers = {
    'Content-Type': 'application/json',
    'x-sensor-key': SENSOR_KEY,
  };

  if (action === 'status') {
    const res = await fetch(`${BASE_URL}/api/simulator`, { headers });
    const data = await res.json();
    console.log(`Simulator status: ${data.enabled ? 'ON (every 3s)' : 'OFF'}`);
    return;
  }

  let body = {};
  if (action === 'on' || action === 'start') {
    body = { enabled: true };
  } else if (action === 'off' || action === 'stop') {
    body = { enabled: false };
  } else if (action === 'toggle') {
    body = {};
  } else {
    console.log('Usage: node scripts/simulate-movement.mjs [on|off|toggle|status]');
    process.exit(1);
  }

  const res = await fetch(`${BASE_URL}/api/simulator`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    console.error(`Failed (${res.status}):`, await res.text());
    process.exit(1);
  }

  const data = await res.json();
  console.log(`Simulator is now: ${data.enabled ? 'ON (updating every 3 seconds)' : 'OFF'}`);
}

run().catch((err) => {
  console.error('Error:', err.message);
  process.exit(1);
});
