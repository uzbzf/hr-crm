'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  MapPin,
  Activity,
  X,
  Route,
  Building2,
  Navigation,
  Monitor,
  Clock,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { useApp } from '@/components/AppProvider';
import { TashkentMap, type MapMarker } from '@/components/TashkentMap';
import type { LivePositionItem, SafeEmployee } from '@/lib/db';

const OFFICE_COORDS = { lat: 41.3111, lng: 69.2797 };

interface HistoryPoint {
  id: number;
  officeX: number | null;
  officeY: number | null;
  zoneName: string | null;
  lat: number | null;
  lng: number | null;
  source: string;
  recordedAt: string;
}

const STATUS_STYLE: Record<string, string> = {
  in_office: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30',
  out_of_office: 'bg-amber-500/15 text-amber-300 border-amber-400/30',
  off_work: 'bg-slate-500/20 text-slate-300 border-slate-400/30',
};

export default function WhereAreEmployeesPage() {
  const { user, t } = useApp();
  const isAdmin = user?.role === 'admin';

  const [employees, setEmployees] = useState<SafeEmployee[]>([]);
  const [positions, setPositions] = useState<LivePositionItem[]>([]);
  const [simulatorEnabled, setSimulatorEnabled] = useState(false);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<number | null>(null);
  const [history, setHistory] = useState<HistoryPoint[]>([]);

  const loadData = useCallback(async () => {
    const [empRes, posRes] = await Promise.all([
      fetch('/api/employees', { cache: 'no-store' }),
      fetch('/api/telemetry/positions', { cache: 'no-store' }),
    ]);
    if (empRes.ok) {
      setEmployees((await empRes.json()).employees || []);
    }
    if (posRes.ok) {
      const data = await posRes.json();
      setPositions(data.positions || []);
      setSimulatorEnabled(Boolean(data.simulatorEnabled));
    }
  }, []);

  const loadHistory = useCallback(async (employeeId: number) => {
    const res = await fetch(`/api/telemetry/history?employeeId=${employeeId}&limit=120`, {
      cache: 'no-store',
    });
    if (res.ok) {
      const data = await res.json();
      setHistory(data.points || []);
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    loadData();
    const timer = setInterval(loadData, 3000);
    return () => clearInterval(timer);
  }, [user, loadData]);

  useEffect(() => {
    if (!selectedEmployeeId) {
      setHistory([]);
      return;
    }
    loadHistory(selectedEmployeeId);
    const timer = setInterval(() => loadHistory(selectedEmployeeId), 3000);
    return () => clearInterval(timer);
  }, [selectedEmployeeId, loadHistory]);

  const handleToggleSimulator = async () => {
    if (!isAdmin) return;
    const res = await fetch('/api/simulator', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: !simulatorEnabled }),
    });
    if (res.ok) {
      const data = await res.json();
      setSimulatorEnabled(Boolean(data.enabled));
      await loadData();
    }
  };

  const posByEmpId = new Map<number, LivePositionItem>();
  for (const p of positions) {
    posByEmpId.set(p.employeeId, p);
  }

  const getActivityText = (emp: SafeEmployee, pos?: LivePositionItem) => {
    if (emp.status === 'off_work') return t.whereEmployees.activityOffWork;
    if (emp.status === 'out_of_office') {
      if (pos?.activeRequestClient) {
        return `${t.whereEmployees.activityClientTrip}: ${pos.activeRequestClient}`;
      }
      return t.whereEmployees.activityCityWalk;
    }
    if (pos?.zoneName) {
      return `${t.whereEmployees.activityInOffice} • ${pos.zoneName}`;
    }
    return `${t.whereEmployees.activityAtDesk} ${emp.deskCode}`;
  };

  // Build map markers: office + active employees (clicking an employee marker shows their route)
  const markers: MapMarker[] = [
    {
      id: 'office',
      title: t.telemetry.officeLabel,
      subtitle: 'г. Ташкент',
      lat: OFFICE_COORDS.lat,
      lng: OFFICE_COORDS.lng,
      variant: 'office',
    },
    ...employees
      .filter((emp) => emp.status !== 'off_work')
      .map((emp) => {
        const pos = posByEmpId.get(emp.id);
        const isOut = emp.status === 'out_of_office';
        // Slight offset around office for in-office employees so every marker is clickable on the map
        const offsetIdx = (emp.id % 6) * 0.00055;
        const lat = isOut && pos?.lat !== null && pos?.lat !== undefined ? pos.lat : OFFICE_COORDS.lat + offsetIdx;
        const lng = isOut && pos?.lng !== null && pos?.lng !== undefined ? pos.lng : OFFICE_COORDS.lng + offsetIdx * 0.8;

        return {
          id: `emp-${emp.id}`,
          title: emp.fullName,
          subtitle: getActivityText(emp, pos),
          detail: emp.position,
          lat,
          lng,
          variant: 'employee' as const,
        };
      }),
  ];

  const handleMarkerClick = (marker: MapMarker) => {
    if (typeof marker.id === 'string' && marker.id.startsWith('emp-')) {
      const empId = Number(marker.id.replace('emp-', ''));
      if (Number.isInteger(empId) && empId > 0) {
        setSelectedEmployeeId(empId);
      }
    }
  };

  const selectedEmployee = employees.find((e) => e.id === selectedEmployeeId) || null;
  const selectedPos = selectedEmployeeId ? posByEmpId.get(selectedEmployeeId) : undefined;

  const routeLatLngs = history
    .filter((pt) => pt.lat !== null && pt.lng !== null)
    .map((pt) => ({ lat: pt.lat as number, lng: pt.lng as number }));

  // Deduplicated consecutive room names for office movement trail
  const visitedRooms: string[] = [];
  for (const pt of history) {
    if (pt.zoneName && visitedRooms[visitedRooms.length - 1] !== pt.zoneName) {
      visitedRooms.push(pt.zoneName);
    }
  }

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white flex items-center gap-3">
              <MapPin className="h-7 w-7 text-cyan-400" />
              {t.whereEmployees.title}
            </h1>
            <p className="text-sm text-slate-400 mt-1">{t.whereEmployees.subtitle}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {selectedEmployeeId && (
              <button
                type="button"
                onClick={() => setSelectedEmployeeId(null)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-medium text-slate-200 bg-slate-900/75 hover:bg-slate-800 border border-white/15 cursor-pointer"
              >
                <X className="h-4 w-4" />
                {t.whereEmployees.clearRoute}
              </button>
            )}

            {isAdmin && (
              <button
                type="button"
                onClick={handleToggleSimulator}
                className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold border transition-colors cursor-pointer ${
                  simulatorEnabled
                    ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40 shadow-lg shadow-emerald-500/15'
                    : 'bg-slate-900/75 text-slate-300 border-white/15 hover:bg-slate-800'
                }`}
              >
                <Activity
                  className={`h-4 w-4 ${simulatorEnabled ? 'text-emerald-400 animate-pulse' : 'text-slate-400'}`}
                />
                {simulatorEnabled ? t.telemetry.simOn : t.telemetry.simOff}
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-5 gap-6">
          {/* Interactive Map with clickable employees & polyline route */}
          <div className="xl:col-span-3 space-y-4">
            <div className="glass-panel rounded-3xl p-4">
              <div className="text-xs text-slate-400 mb-3 flex items-center gap-2">
                <Route className="h-3.5 w-3.5 text-cyan-400" />
                <span>{t.whereEmployees.clickHint}</span>
              </div>
              <TashkentMap
                heightClass="h-[520px]"
                markers={markers}
                selectedMarkerId={selectedEmployeeId ? `emp-${selectedEmployeeId}` : null}
                onMarkerClick={handleMarkerClick}
                routePoints={routeLatLngs}
              />
            </div>

            {/* Selected Employee Route Card */}
            {selectedEmployee && (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="glass-panel rounded-3xl p-5 border border-cyan-400/30 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-base font-bold text-white flex items-center gap-2">
                      {selectedEmployee.fullName}
                      <span
                        className={`text-[11px] font-medium px-2.5 py-0.5 rounded-full border ${
                          STATUS_STYLE[selectedEmployee.status]
                        }`}
                      >
                        {t.employeeStatus[selectedEmployee.status]}
                      </span>
                    </div>
                    <p className="text-xs text-cyan-300 mt-1">
                      {getActivityText(selectedEmployee, selectedPos)}
                    </p>
                  </div>
                  <div className="text-xs font-mono text-slate-400 bg-slate-900/70 px-3 py-1 rounded-xl border border-white/10">
                    {t.whereEmployees.routePoints}: <strong className="text-white">{history.length}</strong>
                  </div>
                </div>

                {history.length === 0 ? (
                  <p className="text-xs text-slate-400">{t.whereEmployees.noRouteYet}</p>
                ) : visitedRooms.length > 0 ? (
                  <div className="pt-2 border-t border-white/10">
                    <div className="text-[11px] uppercase tracking-wider text-slate-400 mb-2">
                      {t.whereEmployees.recentRooms}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      {visitedRooms.slice(-8).map((room, i) => (
                        <React.Fragment key={`${room}-${i}`}>
                          <span className="px-2.5 py-1 rounded-lg bg-slate-900/80 border border-white/10 text-slate-200">
                            {room}
                          </span>
                          {i < Math.min(visitedRooms.length, 8) - 1 && (
                            <span className="text-cyan-400">→</span>
                          )}
                        </React.Fragment>
                      ))}
                    </div>
                  </div>
                ) : null}
              </motion.div>
            )}
          </div>

          {/* Right List: Every employee and what they are doing */}
          <div className="xl:col-span-2 glass-panel rounded-3xl p-5 flex flex-col gap-3 max-h-[680px] overflow-y-auto">
            <h2 className="text-base font-semibold text-white mb-1">
              {t.nav.employees} ({employees.length})
            </h2>

            <div className="space-y-2.5">
              {employees.map((emp) => {
                const pos = posByEmpId.get(emp.id);
                const selected = selectedEmployeeId === emp.id;

                return (
                  <button
                    key={emp.id}
                    type="button"
                    onClick={() => setSelectedEmployeeId(emp.id)}
                    className={`w-full text-left rounded-2xl p-4 border transition-all cursor-pointer ${
                      selected
                        ? 'bg-cyan-500/15 border-cyan-400/50 shadow-lg shadow-cyan-500/10'
                        : 'glass-card hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-sm text-white truncate">
                          {emp.fullName}
                        </div>
                        <div className="text-xs text-slate-400 truncate">{emp.position}</div>
                      </div>
                      <span
                        className={`shrink-0 text-[11px] font-medium px-2.5 py-0.5 rounded-full border ${
                          STATUS_STYLE[emp.status]
                        }`}
                      >
                        {t.employeeStatus[emp.status]}
                      </span>
                    </div>

                    <div className="mt-2.5 pt-2.5 border-t border-white/[0.08] flex items-center justify-between gap-2 text-xs">
                      <span className="inline-flex items-center gap-1.5 text-slate-200 min-w-0">
                        {emp.status === 'in_office' ? (
                          <Building2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                        ) : emp.status === 'out_of_office' ? (
                          <Navigation className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                        ) : (
                          <Clock className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                        )}
                        <span className="truncate">{getActivityText(emp, pos)}</span>
                      </span>

                      <span className="inline-flex items-center gap-1 text-[11px] text-slate-400 shrink-0">
                        <Monitor className="h-3 w-3" />
                        {emp.deskCode}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
