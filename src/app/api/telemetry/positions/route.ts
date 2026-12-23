import { NextResponse } from 'next/server';
import { requireUser } from '@/lib/auth';
import {
  ensureSimulatorSyncedWithDb,
  getLivePositions,
  isSimulatorEnabled,
} from '@/lib/telemetry';

export async function GET() {
  try {
    await requireUser();
    ensureSimulatorSyncedWithDb();
    const positions = getLivePositions();
    const simulatorEnabled = isSimulatorEnabled();
    return NextResponse.json({ positions, simulatorEnabled });
  } catch (err) {
    if (err instanceof Error && err.message === 'UNAUTHORIZED') {
      return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
    }
    console.error('GET /api/telemetry/positions error:', err);
    return NextResponse.json({ error: 'SERVER_ERROR' }, { status: 500 });
  }
}
