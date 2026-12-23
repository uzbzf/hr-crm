'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Radio,
  Compass,
  Clock,
  MapPin,
  Pause,
  Play,
  AlertCircle,
  CheckCircle2,
  Smartphone,
  ShieldCheck,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { useApp } from '@/components/AppProvider';
import { TashkentMap, type MapMarker } from '@/components/TashkentMap';
import { formatTimeInTashkent } from '@/lib/attendance';
import type { SafeEmployee } from '@/lib/db';

const OFFICE_COORDS = { lat: 41.3111, lng: 69.2797 };

interface GpsTrackerPayload {
  employee: SafeEmployee;
  today: {
    checkInAt: string | null;
    checkOutAt: string | null;
    isLate: boolean;
    lateMinutes: number;
  } | null;
  latestPosition: {
    lat: number;
    lng: number;
    source: string;
    updatedAt: string;
  } | null;
  points: Array<{
    id: number;
    lat: number;
    lng: number;
    source: string;
    recordedAt: string;
  }>;
}

export default function GpsTrackPage() {
  const { user, t } = useApp();
  const isTrackedEmployee = user?.login === 'gps_tracker';

  const [data, setData] = useState<GpsTrackerPayload | null>(null);
  const [watching, setWatching] = useState(false);
  const [gpsAccuracy, setGpsAccuracy] = useState<number | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [sentCount, setSentCount] = useState(0);

  const watchIdRef = useRef<number | null>(null);
  const sendIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const latestCoordsRef = useRef<{ lat: number; lng: number; accuracy?: number } | null>(null);
  const lastSentAtRef = useRef<number>(0);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2500);
  };

  const loadTracker = useCallback(async () => {
    const res = await fetch('/api/gps-tracker', { cache: 'no-store' });
    if (res.ok) {
      const json = (await res.json()) as GpsTrackerPayload;
      setData(json);
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    loadTracker();
    const timer = setInterval(loadTracker, 3000);
    return () => clearInterval(timer);
  }, [user, loadTracker]);

  const postGpsCoords = useCallback(
    async (lat: number, lng: number, accuracy?: number) => {
      try {
        const res = await fetch('/api/telemetry/position', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            source: 'gps',
            lat,
            lng,
          }),
        });
        if (res.ok) {
          setSentCount((c) => c + 1);
          if (typeof accuracy === 'number') {
            setGpsAccuracy(Math.round(accuracy));
          }
          setGpsError(null);
          await loadTracker();
        }
      } catch {
        setGpsError(t.gpsTrack.watchError);
      }
    },
    [loadTracker, t.gpsTrack.watchError]
  );

  const stopWatch = useCallback(() => {
    if (sendIntervalRef.current !== null) {
      clearInterval(sendIntervalRef.current);
      sendIntervalRef.current = null;
    }
    if (watchIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setWatching(false);
  }, []);

  const startWatch = useCallback(() => {
    if (!navigator.geolocation) {
      setGpsError(t.gpsTrack.trackingBlockedNote);
      return;
    }
    setGpsError(null);
    stopWatch();

    const id = navigator.geolocation.watchPosition(
      (pos) => {
        latestCoordsRef.current = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
        };
        if (typeof pos.coords.accuracy === 'number') {
          setGpsAccuracy(Math.round(pos.coords.accuracy));
        }
        // Send immediately on first fix, then strictly once every 10 seconds
        if (Date.now() - lastSentAtRef.current >= 10000) {
          lastSentAtRef.current = Date.now();
          postGpsCoords(pos.coords.latitude, pos.coords.longitude, pos.coords.accuracy);
        }
      },
      () => {
        setGpsError(t.gpsTrack.trackingBlockedNote);
        setWatching(false);
      },
      {
        enableHighAccuracy: true,
        maximumAge: 0,
        timeout: 15000,
      }
    );

    sendIntervalRef.current = setInterval(() => {
      if (latestCoordsRef.current && Date.now() - lastSentAtRef.current >= 10000) {
        lastSentAtRef.current = Date.now();
        postGpsCoords(
          latestCoordsRef.current.lat,
          latestCoordsRef.current.lng,
          latestCoordsRef.current.accuracy
        );
      }
    }, 10000);

    watchIdRef.current = id;
    setWatching(true);
  }, [postGpsCoords, stopWatch, t.gpsTrack.trackingBlockedNote]);

  // Auto-start GPS watch for gps_tracker while checked in, and auto-stop when off_work
  useEffect(() => {
    if (!isTrackedEmployee || !data) return;
    if (data.employee.status === 'off_work') {
      stopWatch();
      return;
    }
    if (!watching && watchIdRef.current === null && navigator.geolocation) {
      startWatch();
    }
    return () => {
      stopWatch();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isTrackedEmployee, data?.employee.status]);

  const handleSendOnce = () => {
    if (!navigator.geolocation) {
      setGpsError(t.gpsTrack.trackingBlockedNote);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        await postGpsCoords(pos.coords.latitude, pos.coords.longitude, pos.coords.accuracy);
        showToast(t.gpsTrack.sentOk);
      },
      () => setGpsError(t.gpsTrack.trackingBlockedNote),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const trackedEmp = data?.employee;
  const isLive = Boolean(trackedEmp && trackedEmp.status !== 'off_work' && data?.today?.checkInAt);
  const isFinished = Boolean(data?.today?.checkInAt && data?.today?.checkOutAt);

  const markers: MapMarker[] = [
    {
      id: 'office',
      title: t.telemetry.officeLabel,
      subtitle: 'г. Ташкент',
      lat: OFFICE_COORDS.lat,
      lng: OFFICE_COORDS.lng,
      variant: 'office',
    },
    ...(data?.latestPosition && trackedEmp
      ? [
          {
            id: `gps-${trackedEmp.id}`,
            title: trackedEmp.fullName,
            subtitle: `${t.gpsTrack.liveBadge} • ${data.points.length}`,
            detail: `${t.gpsTrack.updatedLabel}: ${formatTimeInTashkent(data.latestPosition.updatedAt)}`,
            lat: data.latestPosition.lat,
            lng: data.latestPosition.lng,
            variant: 'employee' as const,
          },
        ]
      : []),
  ];

  const routePoints = (data?.points || []).map((pt) => ({
    lat: pt.lat,
    lng: pt.lng,
  }));

  return (
    <AppShell>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white flex items-center gap-3">
              <Smartphone className="h-7 w-7 text-cyan-400" />
              {t.gpsTrack.title}
            </h1>
            <p className="text-sm text-slate-400 mt-1">{t.gpsTrack.subtitle}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <span
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold border ${
                isLive
                  ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/35'
                  : isFinished
                    ? 'bg-slate-700/50 text-slate-300 border-slate-500/30'
                    : 'bg-amber-500/15 text-amber-200 border-amber-400/30'
              }`}
            >
              <Radio className={`h-4 w-4 ${isLive ? 'animate-pulse text-emerald-400' : ''}`} />
              {isLive
                ? t.gpsTrack.liveBadge
                : isFinished
                  ? t.gpsTrack.stoppedBadge
                  : t.gpsTrack.waitingBadge}
            </span>
          </div>
        </div>

        {/* Phone Controls (shown for the tracked employee or any checked-in employee testing GPS) */}
        {isTrackedEmployee && (
          <div className="glass-panel rounded-3xl p-5 border border-cyan-400/25 space-y-4">
            {!isLive ? (
              <div className="flex items-center gap-2.5 text-sm text-amber-200">
                <Clock className="h-5 w-5 shrink-0" />
                <span>{t.gpsTrack.notCheckedInPhone}</span>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-3">
                  <motion.button
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                    type="button"
                    onClick={watching ? stopWatch : startWatch}
                    className={`inline-flex items-center gap-2 px-5 py-3 rounded-xl text-sm font-semibold border cursor-pointer ${
                      watching
                        ? 'bg-amber-500/20 text-amber-200 border-amber-400/35'
                        : 'bg-gradient-to-r from-emerald-500 to-cyan-500 text-white border-transparent shadow-lg shadow-emerald-500/25'
                    }`}
                  >
                    {watching ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                    {watching ? t.gpsTrack.stopPhoneTracking : t.gpsTrack.startPhoneTracking}
                  </motion.button>

                  <button
                    type="button"
                    onClick={handleSendOnce}
                    className="inline-flex items-center gap-2 px-4 py-3 rounded-xl text-sm font-medium text-cyan-200 bg-slate-900/75 hover:bg-slate-800 border border-cyan-400/30 cursor-pointer"
                  >
                    <Compass className="h-4 w-4 text-cyan-400" />
                    {t.gpsTrack.sendOnce}
                  </button>
                </div>

                <div className="flex items-start gap-2 text-xs text-slate-300">
                  <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span>{t.gpsTrack.trackingActiveNote}</span>
                </div>
              </>
            )}

            {toast && (
              <div className="flex items-center gap-2 text-xs text-emerald-300 bg-emerald-500/15 border border-emerald-400/30 rounded-xl px-4 py-2.5">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{toast}</span>
              </div>
            )}

            {gpsError && (
              <div className="flex items-center gap-2 text-xs text-amber-200 bg-amber-500/15 border border-amber-400/30 rounded-xl px-4 py-2.5">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{gpsError}</span>
              </div>
            )}
          </div>
        )}

        {/* Employee summary cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <div className="glass-card rounded-2xl p-4">
            <div className="text-xs text-slate-400">{t.employees.colName}</div>
            <div className="text-base font-bold text-white mt-1">
              {trackedEmp?.fullName || 'Рустам Холматов'}
            </div>
            <div className="text-xs text-cyan-300 mt-0.5">{t.gpsTrack.loginHint}</div>
          </div>

          <div className="glass-card rounded-2xl p-4">
            <div className="text-xs text-slate-400">
              {t.attendance.checkedInAt} / {t.attendance.checkedOutAt}
            </div>
            <div className="text-xl font-bold text-white mt-1 font-mono">
              {formatTimeInTashkent(data?.today?.checkInAt || null)} →{' '}
              {formatTimeInTashkent(data?.today?.checkOutAt || null)}
            </div>
          </div>

          <div className="glass-card rounded-2xl p-4">
            <div className="text-xs text-slate-400">{t.gpsTrack.pointsToday}</div>
            <div className="text-2xl font-bold text-emerald-300 mt-1">
              {data?.points.length || 0}
              {sentCount > 0 && isTrackedEmployee && (
                <span className="text-xs text-slate-400 font-normal ml-2">(+{sentCount})</span>
              )}
            </div>
          </div>

          <div className="glass-card rounded-2xl p-4">
            <div className="text-xs text-slate-400">{t.gpsTrack.lastPoint}</div>
            <div className="text-sm font-mono font-semibold text-white mt-1">
              {data?.latestPosition
                ? `${data.latestPosition.lat.toFixed(5)}, ${data.latestPosition.lng.toFixed(5)}`
                : '—'}
            </div>
            <div className="text-xs text-slate-400 mt-0.5">
              {data?.latestPosition
                ? `${t.gpsTrack.updatedLabel}: ${formatTimeInTashkent(data.latestPosition.updatedAt)}`
                : t.gpsTrack.noPointsYet}
              {gpsAccuracy !== null ? ` • ±${gpsAccuracy} м` : ''}
            </div>
          </div>
        </div>

        {/* Live Map */}
        <div className="glass-panel rounded-3xl p-4 space-y-3">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5 text-cyan-400" />
              {trackedEmp?.fullName} — {t.gpsTrack.title}
            </span>
            <span>{t.dashboard.liveEvery3s}</span>
          </div>
          <TashkentMap
            heightClass="h-[500px]"
            markers={markers}
            selectedMarkerId={trackedEmp ? `gps-${trackedEmp.id}` : null}
            routePoints={routePoints}
          />
        </div>
      </div>
    </AppShell>
  );
}
