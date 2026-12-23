'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Activity,
  Navigation,
  MapPin,
  CheckCircle2,
  AlertCircle,
  Compass,
  Building2,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { useApp } from '@/components/AppProvider';
import { TashkentMap, type MapMarker } from '@/components/TashkentMap';
import type { ClientItem, LivePositionItem } from '@/lib/db';

const OFFICE_COORDS = { lat: 41.3111, lng: 69.2797 };

export default function CityMapPage() {
  const { user, t } = useApp();
  const isAdmin = user?.role === 'admin';

  const [clients, setClients] = useState<ClientItem[]>([]);
  const [positions, setPositions] = useState<LivePositionItem[]>([]);
  const [simulatorEnabled, setSimulatorEnabled] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [sendingGps, setSendingGps] = useState(false);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  };

  const loadPositions = useCallback(async () => {
    const res = await fetch('/api/telemetry/positions', { cache: 'no-store' });
    if (res.ok) {
      const data = await res.json();
      setPositions(data.positions || []);
      setSimulatorEnabled(Boolean(data.simulatorEnabled));
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    fetch('/api/clients', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : { clients: [] }))
      .then((d) => setClients(d.clients || []));

    loadPositions();
    const timer = setInterval(loadPositions, 3000);
    return () => clearInterval(timer);
  }, [user, loadPositions]);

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
      await loadPositions();
    }
  };

  const handleSendRealGps = () => {
    setErrorMsg(null);
    if (!navigator.geolocation) {
      setErrorMsg(t.telemetry.gpsError);
      return;
    }

    setSendingGps(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const res = await fetch('/api/telemetry/position', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              source: 'gps',
              lat: pos.coords.latitude,
              lng: pos.coords.longitude,
            }),
          });
          if (res.ok) {
            showToast(t.telemetry.gpsSent);
            await loadPositions();
          } else {
            setErrorMsg(t.telemetry.gpsError);
          }
        } finally {
          setSendingGps(false);
        }
      },
      () => {
        setErrorMsg(t.telemetry.gpsError);
        setSendingGps(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const outOfOffice = positions.filter(
    (p) => p.status === 'out_of_office' && p.lat !== null && p.lng !== null
  );
  const inOfficeCount = positions.filter((p) => p.status === 'in_office').length;

  const markers: MapMarker[] = [
    {
      id: 'office',
      title: t.telemetry.officeLabel,
      subtitle: 'г. Ташкент',
      lat: OFFICE_COORDS.lat,
      lng: OFFICE_COORDS.lng,
      variant: 'office',
    },
    ...clients.map((c) => ({
      id: `client-${c.id}`,
      title: c.name,
      subtitle: c.address,
      detail: c.phone,
      lat: c.lat,
      lng: c.lng,
      variant: 'client' as const,
    })),
    ...outOfOffice.map((p) => ({
      id: `emp-${p.employeeId}`,
      title: p.fullName,
      subtitle: p.activeRequestClient
        ? `${t.telemetry.destination}: ${p.activeRequestClient}`
        : t.telemetry.randomWalk,
      detail: `${t.telemetry.sourceLabel}: ${p.source}`,
      lat: p.lat!,
      lng: p.lng!,
      variant: 'employee' as const,
    })),
  ];

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
              {t.telemetry.cityMapTitle}
            </h1>
            <p className="text-sm text-slate-400 mt-1">{t.telemetry.cityMapSubtitle}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {user?.status !== 'off_work' && (
              <button
                type="button"
                disabled={sendingGps}
                onClick={handleSendRealGps}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-white bg-gradient-to-r from-indigo-500 to-cyan-500 shadow-lg shadow-indigo-500/25 disabled:opacity-60 cursor-pointer"
              >
                <Compass className="h-4 w-4" />
                {t.telemetry.sendGps}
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

        <AnimatePresence>
          {toast && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="flex items-center gap-2 text-xs text-emerald-300 bg-emerald-500/15 border border-emerald-400/30 rounded-xl px-4 py-3"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{toast}</span>
            </motion.div>
          )}
          {errorMsg && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="flex items-center gap-2 text-xs text-rose-300 bg-rose-500/15 border border-rose-400/30 rounded-xl px-4 py-3"
            >
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Stats */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="glass-card rounded-2xl p-4 flex items-center justify-between">
            <div>
              <div className="text-xs text-slate-400">{t.telemetry.liveInOffice}</div>
              <div className="text-2xl font-bold text-emerald-300 mt-1">{inOfficeCount}</div>
            </div>
            <Building2 className="h-6 w-6 text-emerald-400/70" />
          </div>
          <div className="glass-card rounded-2xl p-4 flex items-center justify-between">
            <div>
              <div className="text-xs text-slate-400">{t.telemetry.liveOutOfOffice}</div>
              <div className="text-2xl font-bold text-amber-300 mt-1">{outOfOffice.length}</div>
            </div>
            <Navigation className="h-6 w-6 text-amber-400/70" />
          </div>
          <div className="glass-card rounded-2xl p-4 flex items-center justify-between">
            <div>
              <div className="text-xs text-slate-400">{t.dashboard.totalClients}</div>
              <div className="text-2xl font-bold text-cyan-300 mt-1">{clients.length}</div>
            </div>
            <MapPin className="h-6 w-6 text-cyan-400/70" />
          </div>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-4 gap-6">
          {/* Map */}
          <div className="xl:col-span-3 glass-panel rounded-3xl p-4">
            <TashkentMap heightClass="h-[520px]" markers={markers} />
            <div className="mt-3 text-xs text-slate-400 flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded bg-emerald-400" />
                {t.telemetry.officeLabel}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-full bg-amber-400" />
                {t.telemetry.liveOutOfOffice}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-full bg-indigo-400" />
                {t.nav.clients}
              </span>
            </div>
          </div>

          {/* Out-of-office live list */}
          <div className="glass-panel rounded-3xl p-5 flex flex-col gap-3">
            <h2 className="text-base font-semibold text-white">
              {t.telemetry.liveOutOfOffice}
            </h2>
            {outOfOffice.length === 0 ? (
              <p className="text-xs text-slate-400">{t.telemetry.noOutOfOffice}</p>
            ) : (
              <div className="space-y-3">
                {outOfOffice.map((p) => (
                  <div key={p.employeeId} className="glass-card rounded-2xl p-3.5 space-y-1">
                    <div className="font-semibold text-sm text-white">{p.fullName}</div>
                    <div className="text-xs text-slate-400">{p.position}</div>
                    <div className="text-xs text-amber-300 pt-1">
                      {p.activeRequestClient
                        ? `${t.telemetry.destination}: ${p.activeRequestClient}`
                        : t.telemetry.randomWalk}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500">
                      {p.lat?.toFixed(5)}, {p.lng?.toFixed(5)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
