import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { recordPositionUpdate, type IncomingPositionInput } from '@/lib/telemetry';

function hasValidSensorKey(request: Request): boolean {
  const key = request.headers.get('x-sensor-key');
  const expected = process.env.SENSOR_API_KEY;
  if (!expected || !key) return false;
  return key === expected;
}

/**
 * Single unified endpoint for ALL location updates:
 * - Movement simulator (`scripts/simulate-movement.mjs` or built-in toggle)
 * - Real mobile phone GPS (`navigator.geolocation`)
 * - Physical indoor/outdoor beacons & sensors (`x-sensor-key` header)
 */
export async function POST(request: Request) {
  try {
    const sensorAuthorized = hasValidSensorKey(request);
    const user = sensorAuthorized ? null : await getCurrentUser();

    if (!sensorAuthorized && !user) {
      return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
    }

    const body = await request.json();

    // Support both single update and batch updates ({ positions: [...] })
    const items: IncomingPositionInput[] = Array.isArray(body.positions)
      ? body.positions
      : [body];

    const results = [];
    let recordedCount = 0;

    for (const item of items) {
      const targetEmployeeId = sensorAuthorized
        ? Number(item.employeeId)
        : user!.role === 'admin' && item.employeeId
          ? Number(item.employeeId)
          : user!.id;

      const res = recordPositionUpdate({
        employeeId: targetEmployeeId,
        source: item.source || (sensorAuthorized ? 'sensor' : 'gps'),
        officeX: item.officeX,
        officeY: item.officeY,
        zoneName: item.zoneName,
        lat: item.lat,
        lng: item.lng,
      });

      if (res.recorded) recordedCount++;
      results.push({ employeeId: targetEmployeeId, ...res });
    }

    return NextResponse.json({
      ok: true,
      recorded: recordedCount,
      total: items.length,
      results,
    });
  } catch (err) {
    console.error('POST /api/telemetry/position error:', err);
    return NextResponse.json({ error: 'SERVER_ERROR' }, { status: 500 });
  }
}
