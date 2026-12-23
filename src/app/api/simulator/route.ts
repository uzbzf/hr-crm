import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { isSimulatorEnabled, setSimulatorEnabled } from '@/lib/telemetry';

function hasValidSensorKey(request: Request): boolean {
  const key = request.headers.get('x-sensor-key');
  const expected = process.env.SENSOR_API_KEY;
  if (!expected || !key) return false;
  return key === expected;
}

export async function GET(request: Request) {
  try {
    const sensorAuthorized = hasValidSensorKey(request);
    const user = sensorAuthorized ? null : await getCurrentUser();
    if (!sensorAuthorized && !user) {
      return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
    }
    return NextResponse.json({ enabled: isSimulatorEnabled() });
  } catch (err) {
    console.error('GET /api/simulator error:', err);
    return NextResponse.json({ error: 'SERVER_ERROR' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const sensorAuthorized = hasValidSensorKey(request);
    const user = sensorAuthorized ? null : await getCurrentUser();

    if (!sensorAuthorized && !user) {
      return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
    }
    if (!sensorAuthorized && user?.role !== 'admin') {
      return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
    }

    const body = await request.json().catch(() => ({}));
    const nextState =
      typeof body.enabled === 'boolean' ? body.enabled : !isSimulatorEnabled();

    const result = setSimulatorEnabled(nextState);
    return NextResponse.json(result);
  } catch (err) {
    console.error('POST /api/simulator error:', err);
    return NextResponse.json({ error: 'SERVER_ERROR' }, { status: 500 });
  }
}
